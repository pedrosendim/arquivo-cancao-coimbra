// Motor dos acordes: o modelo BTC (Park et al., ISMIR 2019, licença MIT; convertido por scripts/modelos/exportar_btc.py)
// corre neste browser, com o onnxruntime-web do cdnjs. Recebe o som já em memória (a captura do leitor, ou um ficheiro de
// quem ouve) e devolve os acordes com os tempos. O som nunca sai do browser e não se guarda.
//
// Entrada do modelo: o CQT do BTC (144 bandas, 24 por oitava desde o Dó1, um quadro a cada 2048/22050 s, em blocos de
// 10 s independentes, como no treino), log(|C| + 1e-6), normalizado com a média e o desvio do treino. Calcula-se aqui a
// 11 025 Hz com núcleos esparsos no domínio da frequência; comparado com a librosa (o que o BTC usa), dá os mesmos
// acordes em 98% dos quadros.
//
// O tempo: cada quadro é um instante da música (do vídeo). amostraEm(t) diz em que amostra do som está esse instante, o
// que permite analisar uma captura feita a 2× (o leitor acelera sem mudar o tom: as notas são as mesmas, só mais curtas)
// ou com paragens pelo meio (amostraEm devolve null onde não há som).

const ORT = 'https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.20.1/';
export const SR_MOTOR = 11025;
const BINS = 144, POR_OITAVA = 24, FMIN = 32.703195662574764, HOP = 2048 / 22050, BLOCO = 10, QUADROS = 108, N = 16384;
const SILENCIO = Math.log(1e-6);
// qualidades do vocabulário largo do BTC → tipos do arquivo (site/js/acordes.js, TIPOS): as que lá não existem contam
// para a mais próxima (6.ª → tríade; m(7M) → menor; meio-diminuto e diminuto com sétima → diminuto; sus2 → maior)
const QUALIDADES = ['m', '', 'dim', 'aug', 'm', '', 'm7', 'm', 'maj7', '7', 'dim', 'dim', '', 'sus4'];
const NOTAS_TIPO = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], dim: [0, 3, 6], aug: [0, 4, 8], sus4: [0, 5, 7] };

// ---- FFT complexa (raiz 2, tabelas feitas uma vez)
let tabela = null;
function prepararFft() {
  if (tabela) return tabela;
  const inv = new Uint32Array(N), cos = new Float64Array(N / 2), sen = new Float64Array(N / 2), bits = Math.log2(N);
  for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); inv[i] = r; }
  for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos(-2 * Math.PI * i / N); sen[i] = Math.sin(-2 * Math.PI * i / N); }
  return (tabela = { inv, cos, sen });
}
function fft(re, im) {
  const { inv, cos, sen } = prepararFft();
  for (let i = 0; i < N; i++) { const j = inv[i]; if (i < j) { let x = re[i]; re[i] = re[j]; re[j] = x; x = im[i]; im[i] = im[j]; im[j] = x; } }
  for (let len = 2; len <= N; len <<= 1) {
    const meio = len >> 1, passo = N / len;
    for (let i = 0; i < N; i += len) {
      for (let j = 0, w = 0; j < meio; j++, w += passo) {
        const a = i + j, b = a + meio, cr = cos[w], ci = sen[w], tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}

// ---- núcleos do CQT: para cada banda, a transformada da onda (Hann × exponencial complexa, norma L1), só onde conta,
// já com a escala da librosa (raiz do comprimento do filtro a 22 050 Hz)
let nucleos = null;
function prepararNucleos() {
  if (nucleos) return nucleos;
  const Q = 1 / (2 ** (1 / POR_OITAVA) - 1), re = new Float64Array(N), im = new Float64Array(N);
  nucleos = [];
  for (let k = 0; k < BINS; k++) {
    const f = FMIN * 2 ** (k / POR_OITAVA), L = Q * SR_MOTOR / f, a = Math.floor(-L / 2), n = Math.floor(L / 2) - a;
    re.fill(0); im.fill(0);
    let soma = 0;
    for (let i = 0; i < n; i++) soma += 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
    for (let i = 0; i < n; i++) {
      const w = (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)) / soma, fase = 2 * Math.PI * f * (a + i) / SR_MOTOR;
      re[N / 2 + a + i] = w * Math.cos(fase); im[N / 2 + a + i] = -w * Math.sin(fase); // conj(b)
    }
    fft(re, im);
    const escala = Math.sqrt(L * 22050 / SR_MOTOR) / N;
    let max = 0; for (let i = 0; i < N; i++) max = Math.max(max, Math.hypot(re[i], im[i]));
    const idx = [], kr = [], ki = [];
    for (let i = 0; i < N; i++) if (Math.hypot(re[i], im[i]) > max * 0.0054) { idx.push(i); kr.push(re[i] * escala); ki.push(-im[i] * escala); } // conj(FFT(conj b))
    nucleos.push({ idx: Int32Array.from(idx), kr: Float64Array.from(kr), ki: Float64Array.from(ki) });
  }
  return nucleos;
}

const pausa = () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => ok(); c.port2.postMessage(0); });

/** Os quadros do CQT nos instantes da música: Float32Array(nQuadros × 144) e os tempos de cada quadro. */
export async function cqtDoSinal(x, { amostraEm = (t) => t * SR_MOTOR, duracao = x.length / SR_MOTOR, aoProgresso = () => {} } = {}) {
  const nk = prepararNucleos(), quadros = [];
  for (let w = 0; w * BLOCO < duracao; w++) {
    const resto = duracao - w * BLOCO, n = resto >= BLOCO ? QUADROS : 1 + Math.floor(resto / HOP);
    const ini = amostraEm(w * BLOCO), fim = amostraEm(Math.min(duracao, (w + 1) * BLOCO));
    for (let j = 0; j < n; j++) quadros.push({ t: w * BLOCO + j * HOP, a: ini ?? 0, b: fim ?? x.length });
  }
  const saida = new Float32Array(quadros.length * BINS).fill(SILENCIO), re = new Float64Array(N), im = new Float64Array(N);
  const encher = (q, arr) => {
    arr.fill(0);
    const c = amostraEm(q.t);
    if (c === null || c === undefined) return false;
    const c0 = Math.round(c) - N / 2, i0 = Math.max(Math.round(q.a), c0, 0), i1 = Math.min(Math.round(q.b), c0 + N, x.length);
    for (let i = i0; i < i1; i++) arr[i - c0] = x[i];
    return i1 > i0;
  };
  // dois quadros de cada vez: um na parte real e outro na imaginária da mesma FFT
  for (let q = 0; q < quadros.length; q += 2) {
    const tem1 = encher(quadros[q], re), tem2 = q + 1 < quadros.length && encher(quadros[q + 1], im);
    if (!tem1 && !tem2) continue;
    if (!tem2) im.fill(0);
    fft(re, im);
    for (let k = 0; k < BINS; k++) {
      const { idx, kr, ki } = nk[k];
      let r1 = 0, i1 = 0, r2 = 0, i2 = 0;
      for (let m = 0; m < idx.length; m++) {
        const p = idx[m], o = (N - p) % N, zr = re[p], zi = im[p], mr = re[o], mi = im[o];
        const ar = (zr + mr) / 2, ai = (zi - mi) / 2, br = (zi + mi) / 2, bi = (mr - zr) / 2;
        r1 += ar * kr[m] - ai * ki[m]; i1 += ar * ki[m] + ai * kr[m];
        r2 += br * kr[m] - bi * ki[m]; i2 += br * ki[m] + bi * kr[m];
      }
      if (tem1) saida[q * BINS + k] = Math.log(Math.hypot(r1, i1) + 1e-6);
      if (tem2) saida[(q + 1) * BINS + k] = Math.log(Math.hypot(r2, i2) + 1e-6);
    }
    if (q % 40 === 0) { aoProgresso(q / quadros.length); await pausa(); }
  }
  return { cqt: saida, tempos: quadros.map((q) => q.t) };
}

// ---- o modelo
let sessao = null, meta = null, ortMod = null;
/** Carrega o modelo (uma vez). Nos testes passa-se { ort, modelo (bytes), meta }. */
export async function prepararMotor({ ort = null, modelo = null, meta: m = null } = {}) {
  if (sessao) return;
  ortMod = ort || await import(`${ORT}ort.wasm.min.mjs`);
  if (!ort) { ortMod.env.wasm.wasmPaths = ORT; ortMod.env.wasm.numThreads = 1; }
  meta = m || await (await fetch('modelos/btc-acordes.json')).json();
  sessao = await ortMod.InferenceSession.create(modelo || 'modelos/btc-acordes.onnx', { executionProviders: ['wasm'] });
}

/** Classe mais provável de cada quadro (sem «X», acorde desconhecido): Int16Array, com .confianca (a probabilidade dessa
 *  classe segundo o modelo, de 0 a 1, por quadro). */
export async function classesDoCqt(cqt) {
  await prepararMotor();
  const n = cqt.length / BINS, blocos = Math.ceil(n / QUADROS), out = new Int16Array(n), ent = new Float32Array(QUADROS * BINS);
  out.confianca = new Float32Array(n);
  for (let b = 0; b < blocos; b++) {
    ent.fill(0); // como no BTC: o fim do último bloco fica a zero, já normalizado
    for (let i = 0; i < QUADROS * BINS && b * QUADROS * BINS + i < cqt.length; i++) ent[i] = (cqt[b * QUADROS * BINS + i] - meta.media) / meta.desvio;
    const r = await sessao.run({ cqt: new ortMod.Tensor('float32', ent, [1, QUADROS, BINS]) });
    const lg = r.logits.data, nc = meta.classes.length;
    for (let i = 0; i < QUADROS && b * QUADROS + i < n; i++) {
      let melhor = 169, v = -Infinity;
      for (let c = 0; c < nc; c++) if (c !== 168 && lg[i * nc + c] > v) { v = lg[i * nc + c]; melhor = c; }
      out[b * QUADROS + i] = melhor;
      let soma = 0; for (let c = 0; c < nc; c++) soma += Math.exp(lg[i * nc + c] - v);
      out.confianca[b * QUADROS + i] = 1 / soma;
    }
    await pausa();
  }
  return out;
}

const LIMIAR_ENERGIA = 0.04, LIMIAR_CONFIANCA = 0.35;
/** Classe do BTC → acorde do arquivo ('r|t', 'r|t/b' invertido, ou 'N'). */
const acordeDe = (c) => (c >= 168 ? 'N' : `${Math.floor(c / 14)}|${QUALIDADES[c % 14]}`);

/** Acordes de um sinal mono a SR_MOTOR Hz: { linha: [{ t, a }], tempos, classes }. Os troços com menos de 3 quadros
 *  (≈ 0,28 s) juntam-se ao anterior; o baixo (a nota mais forte entre o Dó1 e o Si2) marca as inversões claras. */
export async function acordesDoSinal(x, opcoes = {}) {
  const { aoProgresso = () => {} } = opcoes;
  const [{ cqt, tempos }] = await Promise.all([cqtDoSinal(x, { ...opcoes, aoProgresso: (p) => aoProgresso(0.8 * p) }), prepararMotor()]);
  const classes = await classesDoCqt(cqt);
  aoProgresso(0.95);
  // antes de a música começar (silêncio, conversa, palmas) não há acorde: ficam sem acorde (N) os quadros muito baixos (abaixo
  // de 4% da energia que a música costuma ter) e aqueles em que o modelo hesita muito (o acorde mais provável abaixo de 35%)
  const energia = new Float64Array(classes.length);
  for (let i = 0; i < classes.length; i++) { let e = 0; for (let k = 0; k < BINS; k++) e += Math.exp(cqt[i * BINS + k]); energia[i] = e; }
  const tipica = Float64Array.from(energia).sort()[Math.floor(classes.length * 0.9)] || 1;
  for (let i = 0; i < classes.length; i++) if (energia[i] < LIMIAR_ENERGIA * tipica || classes.confianca[i] < LIMIAR_CONFIANCA) classes[i] = 169;
  const trocos = [];
  for (let i = 0; i < classes.length; i++) {
    const c = classes[i], u = trocos[trocos.length - 1];
    if (u && u.c === c) u.fim = i + 1; else trocos.push({ c, ini: i, fim: i + 1 });
  }
  const limpos = [];
  for (const s of trocos) {
    const u = limpos[limpos.length - 1];
    if (u && (s.fim - s.ini < 3 || u.c === s.c)) u.fim = s.fim; else limpos.push({ ...s });
  }
  const linha = limpos.map((s) => {
    let a = acordeDe(s.c);
    if (a !== 'N') { // inversão: o baixo do troço é outra nota do acorde e a fundamental quase não se ouve no grave
      const grave = new Float64Array(12);
      for (let i = s.ini; i < s.fim; i++) for (let k = 0; k < 48; k += 2) grave[(k / 2) % 12] += Math.exp(cqt[i * BINS + k]);
      const [r, t] = a.split('|'), max = Math.max(...grave), baixo = grave.indexOf(max), notas = NOTAS_TIPO[t].map((v) => (+r + v) % 12);
      if (baixo !== +r && notas.includes(baixo) && grave[+r] < 0.45 * max) a += `/${baixo}`;
    }
    return { t: +tempos[s.ini].toFixed(2), a };
  });
  return { linha, tempos, classes };
}

/** O mapa tempo do vídeo → amostra de uma captura: pontos [amostra, tempo] (um por bloco de som), partidos onde o tempo
 *  salta (o vídeo parou, carregou, saltou); em cada troço, uma reta pelos mínimos quadrados. escala: amostras da captura
 *  → amostras do sinal analisado. Devolve amostraEm(t) (null onde não houve som) e a duração coberta. */
export function mapaDaCaptura(pontos, srCaptura, escala = SR_MOTOR / srCaptura) {
  const trocos = [];
  let atual = [];
  for (let i = 0; i < pontos.length; i++) {
    const [s, v] = pontos[i], u = atual[atual.length - 1];
    if (u) {
      const ritmo = atual.length > 1 ? (u[1] - atual[0][1]) / Math.max(1, u[0] - atual[0][0]) : 2 / srCaptura;
      if (Math.abs(v - (u[1] + ritmo * (s - u[0]))) > 0.5) { trocos.push(atual); atual = []; }
    }
    atual.push([s, v]);
  }
  if (atual.length) trocos.push(atual);
  const retas = trocos.filter((p) => p.length >= 4).map((p) => {
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const [s, v] of p) { sx += s; sy += v; sxx += s * s; sxy += s * v; }
    const n = p.length, b = (n * sxy - sx * sy) / ((n * sxx - sx * sx) || 1), a = (sy - b * sx) / n;
    return { a, b, v0: a + b * p[0][0], v1: a + b * p[p.length - 1][0] };
  }).filter((r) => r.b > 0);
  const amostraEm = (t) => {
    const r = retas.find((q) => t >= q.v0 - 0.05 && t <= q.v1 + 0.05);
    return r ? ((t - r.a) / r.b) * escala : null;
  };
  return { amostraEm, duracao: retas.length ? Math.max(...retas.map((r) => r.v1)) : 0 };
}
