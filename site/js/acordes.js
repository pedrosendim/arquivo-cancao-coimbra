// Acordes dos vídeos: análise no próprio browser, guardar e ler no arquivo, nomes e digitação.
//
// Motor (desde 14-11-2026): durante a captura, o som fica só na memória; no fim passa pelo modelo BTC (site/js/motor-
// acordes.js), uma rede treinada para reconhecer acordes. O método antigo, descrito a seguir, continua a correr durante a
// captura: dá o andamento e serve de recurso se o modelo não carregar.
//
// Análise: o leitor do YouTube é de outro site e a página não lhe pode ouvir o som; por isso pede-se licença para ouvir
// este separador (getDisplayMedia, Chrome e Edge no computador) e toca-se o vídeo do princípio ao fim a 2× (o máximo do
// leitor), sem som nas colunas. Nada se descarrega: o som só passa pela análise, em memória. Espetro → croma (energia de
// cada uma das 12 notas, só os picos) e croma do grave → acordes maiores, menores e de sétima, com preferência pelos da
// tonalidade (perfis de Krumhansl) → suavização (só muda de acorde quando o novo ganha em dois quadros seguidos).
//
// Guardar: decisão do fundador (14-11-2026) — a primeira análise de quem visita fica logo no arquivo para todos, marcada
// «por rever», até um editor a corrigir ou rever (online/api/acordes.js; na cópia local, scripts/servidor.py). Só nomes de
// acordes e tempos, nunca o áudio. Os acordes guardam-se como soam: 'r|t' (r = 0 dó … 11 si; t = '' maior, 'm', '7').
//
// Nomes de Coimbra: a guitarra e a viola de Coimbra estão «em Si♭». Os tocadores dão às notas os nomes de sempre, mas o
// que soa é um tom abaixo (um Ré tocado soa Dó): por omissão mostra-se o acorde ouvido mais um tom (indicação do fundador).

import { acordesDoSinal, mapaDaCaptura, SR_MOTOR } from './motor-acordes.js';
import { DIGITACOES } from './digitacoes.js';

export const NOMES_PT = ['Dó', 'Dó#', 'Ré', 'Mi♭', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Si♭', 'Si'];
export const NOMES_EN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
// tipos de acorde: maior, menor, sétima, menor com sétima, sétima maior, diminuto, aumentado e suspenso (4.ª). Os acordes
// guardam-se como 'r|t' ou, invertidos, 'r|t/b' (b = a nota do baixo, como soa)
export const TIPOS = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], dim: [0, 3, 6], aug: [0, 4, 8], sus4: [0, 5, 7] };
// os menos comuns têm de ganhar com mais clareza (senão a análise via-os em todo o lado)
const PENALIDADE = { '': 0, m: 0, 7: 0.015, m7: 0.025, maj7: 0.035, dim: 0.04, aug: 0.045, sus4: 0.045 };
const SUFIXO = { '': '', m: ' m', 7: '7', m7: ' m7', maj7: '7M', dim: 'º', aug: '+', sus4: 'sus4' };
const SUFIXO_EN = { '': '', m: 'm', 7: '7', m7: 'm7', maj7: 'maj7', dim: 'dim', aug: 'aug', sus4: 'sus4' };
export const GRAUS = { 0: 'I', 3: '♭III', 4: 'III', 5: 'IV', 6: '♭V', 7: 'V', 8: '♯V', 10: '♭VII', 11: 'VII' };
const PESOS = [1, 0.9, 0.85, 0.6];
const ACORDES = [];
for (let r = 0; r < 12; r++) for (const [t, iv] of Object.entries(TIPOS)) {
  const v = new Float32Array(12); iv.forEach((i, k) => { v[(r + i) % 12] = PESOS[k]; });
  const n = Math.hypot(...v); for (let i = 0; i < 12; i++) v[i] /= n;
  ACORDES.push({ r, t, v });
}
const KK_MAIOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MENOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

// ---- nomes
/** Fundamental e tipo do acorde como se mostra: o que soa + um tom (nomes de Coimbra) + a transposição pedida. */
export function comoSeMostra(a, { tom = 0, coimbra = true } = {}) {
  if (!a || a === 'N') return null;
  const [r, resto] = a.split('|'), [t, b] = resto.split('/'), mover = (x) => (+x + tom + (coimbra ? 2 : 0) + 120) % 12;
  return { r: mover(r), t: t in TIPOS ? t : '', ...(b !== undefined ? { b: mover(b) } : {}) };
}
export function nomeAcorde(a, op = {}) {
  const m = comoSeMostra(a, op);
  if (!m) return '—';
  const nomes = op.letras ? NOMES_EN : NOMES_PT;
  return nomes[m.r] + (op.letras ? SUFIXO_EN : SUFIXO)[m.t] + (m.b !== undefined ? `/${nomes[m.b]}` : '');
}

// ---- guardar e ler
export async function lerAcordes(chave) {
  try { const r = await (await fetch(`/api/acordes?chave=${encodeURIComponent(chave)}`)).json(); return r?.linha?.length ? r : null; } catch { return null; }
}
/** Correção de um editor (assinada no servidor com quem a fez): a lista inteira, e se fica revista. nota: o que corrigiu. */
export async function corrigirAcordes(chave, linha, { batida = null, cobertura = 0, revisto = false, nota = '' } = {}) {
  const corpo = { chave, linha: linha.map((x) => [x.t, x.a]), cobertura: cobertura || Math.max(0, ...linha.map((x) => x.t)), ...(batida ? { batida } : {}),
    revisto: !!revisto, ...(String(nota).trim() ? { nota: String(nota).trim().slice(0, 300) } : {}) };
  const r = await (await fetch('/api/acordes/corrigir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  if (r.erro) throw new Error(r.erro);
  return r;
}
export async function guardarAnalise(chave, linha, batida = null, cobertura = 0, { onda = null, ondaPs = null, motor = null } = {}) {
  const corpo = { chave, linha: linha.map((x) => [x.t, x.a]), cobertura: cobertura || Math.max(0, ...linha.map((x) => x.t)), ...(batida ? { batida } : {}),
    ...(onda?.length ? { onda, ondaPs: ondaPs || 4 } : {}), ...(motor ? { motor } : {}) };
  const r = await (await fetch('/api/acordes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json();
  if (r.erro) throw new Error(r.erro);
  return r;
}

// ---- análise
function preparar(sr, n) {
  const hz = sr / n, bins = [];
  for (let k = Math.ceil(52 / hz); k < Math.min(n / 2, 2100 / hz); k++) {
    const f = k * hz, midi = 69 + 12 * Math.log2(f / 440), d = Math.abs(midi - Math.round(midi));
    if (d > 0.4) continue;
    bins.push({ k, pc: ((Math.round(midi) % 12) + 12) % 12, w: Math.cos(Math.PI * d) ** 2, grave: f < 260, lado: Math.max(2, Math.round(f * 0.05 / hz)) });
  }
  return { bins, lin: new Float32Array(n / 2), acum: new Float64Array(n / 2 + 1) };
}
function cromaDe(p) {
  let soma = 0; for (let i = 0; i < p.lin.length; i++) { soma += p.lin[i]; p.acum[i + 1] = soma; }
  const croma = new Float32Array(12), grave = new Float32Array(12);
  for (const b of p.bins) {
    const a = Math.max(0, b.k - b.lado), z = Math.min(p.lin.length - 1, b.k + b.lado), media = (p.acum[z + 1] - p.acum[a]) / (z - a + 1);
    const pico = p.lin[b.k] - 1.3 * media; if (pico <= 0) continue;
    const v = Math.sqrt(pico) * b.w; croma[b.pc] += v; if (b.grave) grave[b.pc] += v;
  }
  return { croma, grave, max: Math.max(...croma) };
}
const PREFER = new Map();
function tonalidade(longo) {
  let best = -2, ch = null;
  for (let r = 0; r < 12; r++) for (const [perfil, menor] of [[KK_MAIOR, false], [KK_MENOR, true]]) {
    let sxy = 0, sx = 0, sy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < 12; i++) { const x = longo[(i + r) % 12], y = perfil[i]; sxy += x * y; sx += x; sy += y; sxx += x * x; syy += y * y; }
    const cor = (12 * sxy - sx * sy) / Math.sqrt((12 * sxx - sx * sx) * (12 * syy - sy * sy) || 1);
    if (cor > best) { best = cor; ch = `${r}|${menor}`; }
  }
  if (!PREFER.has(ch)) {
    const [r0, m] = ch.split('|'), r = +r0, prefer = new Set(), idx = (q, t) => ACORDES.findIndex((a) => a.r === q % 12 && a.t === t);
    const graus = m === 'true' ? [[0, 'm'], [3, ''], [5, 'm'], [7, ''], [7, '7'], [8, ''], [10, ''], [2, '7']] : [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [7, '7'], [9, 'm'], [2, '7'], [4, '7'], [9, '7']];
    for (const [g, t] of graus) prefer.add(idx(r + g, t));
    PREFER.set(ch, prefer);
  }
  return PREFER.get(ch);
}
function passo(e, { croma, grave, max }, energia) {
  if (energia < 1e-7 || max <= 0) { if (e.atual === 'N') return null; e.atual = 'N'; return 'N'; }
  const c = croma.map((x) => x / max), norma = Math.hypot(...c), maxG = Math.max(...grave);
  for (let i = 0; i < 12; i++) e.longo[i] = e.longo[i] * 0.985 + c[i] * 0.015;
  const prefer = tonalidade(e.longo), baixo = maxG > 0 ? grave.indexOf(maxG) : -1;
  let melhor = 0;
  ACORDES.forEach((ac, i) => {
    let s = 0; for (let k = 0; k < 12; k++) s += ac.v[k] * c[k];
    // o baixo ajuda o acorde que o contém (fundamental ou não, para as inversões) e um pouco mais quando é a fundamental
    const temBaixo = baixo >= 0 && TIPOS[ac.t].some((iv) => (ac.r + iv) % 12 === baixo);
    s = s / norma - PENALIDADE[ac.t] + (temBaixo ? 0.05 : 0) + (baixo === ac.r ? 0.04 : 0) + (prefer.has(i) ? 0.04 : 0);
    e.s[i] = e.s[i] * 0.6 + s * 0.4;
    if (e.s[i] > e.s[melhor]) melhor = i;
  });
  const novo = e.s[melhor] > 0.62 ? `${ACORDES[melhor].r}|${ACORDES[melhor].t}` : 'N';
  if (novo === e.atual) { e.candidato = null; return null; }
  if (novo === e.candidato) e.vezes++; else { e.candidato = novo; e.vezes = 1; }
  if (e.vezes >= 3) { // três quadros seguidos (≈ 0,3 s): menos oscilação entre acordes vizinhos
    e.atual = novo; e.candidato = null;
    if (novo === 'N' || maxG <= 0) return novo;
    // invertido: o baixo é outra nota do acorde, claramente mais forte do que a fundamental
    const ac = ACORDES[melhor], baixo = grave.indexOf(maxG), notas = TIPOS[ac.t].map((x) => (ac.r + x) % 12);
    return baixo !== ac.r && notas.includes(baixo) && grave[ac.r] < 0.55 * maxG ? `${novo}/${baixo}` : novo;
  }
  return null;
}

/** Analisa o item do leitor pelo relógio dele (site/js/leitor.js: tempo, duracao, aTocar, irPara, tocar, pausar,
 *  mudarVelocidade): pede licença para ouvir o separador, toca do princípio ao fim a 2× (à velocidade normal onde a
 *  plataforma não deixa acelerar) sem som e devolve { parar, acabou } — acabou() chama-se quando o item chega ao fim.
 *  aoProgresso(0…1), aoFim(linha) e aoErro(mensagem) dizem como corre. */
/** Pede licença para ouvir este separador (uma vez serve para muitas análises seguidas). Devolve { stream, ctx, an, sp,
 *  fechar } ou lança um erro com a explicação. A análise anda ao ritmo do próprio som (ScriptProcessor), e não de
 *  temporizadores, que o browser abranda nos separadores escondidos. */
export async function pedirCaptura() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: true, preferCurrentTab: true, selfBrowserSurface: 'include', systemAudio: 'exclude',
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true },
    });
  } catch { throw new Error('Sem licença para ouvir: escolha «Este separador» e marque «Partilhar também o áudio».'); }
  stream.getVideoTracks().forEach((t) => t.stop());
  if (!stream.getAudioTracks().length) { stream.getTracks().forEach((t) => t.stop()); throw new Error('A partilha veio sem som: marque «Partilhar também o áudio».'); }
  const ctx = new AudioContext(), an = ctx.createAnalyser();
  an.fftSize = 16384; an.smoothingTimeConstant = 0;
  const src = ctx.createMediaStreamSource(stream), sp = ctx.createScriptProcessor(2048, 1, 1), mudo = ctx.createGain(), curto = ctx.createAnalyser();
  curto.fftSize = 2048; curto.smoothingTimeConstant = 0; // janela curta: os ataques das notas, para o andamento
  mudo.gain.value = 0; src.connect(an); src.connect(curto); src.connect(sp); sp.connect(mudo); mudo.connect(ctx.destination);
  return { stream, ctx, an, curto, sp, fechar: () => { stream.getTracks().forEach((t) => t.stop()); ctx.close(); } };
}

/** Velocidade a que se toca para analisar um vídeo: 1× por omissão (o modelo ouve o som tal como foi gravado); 2× leva
 *  metade do tempo, mas o leitor encurta o som e cada janela apanha o dobro da música. Escolhe-se em «Mais definições».
 *  A análise em lote (#/acordes/analisar) vai sempre a 2×. */
export const velocidadeAnalise = () => { try { return JSON.parse(localStorage.getItem('acordesVelocidade')) === 2 ? 2 : 1; } catch { return 1; } };
export const mudarVelocidadeAnalise = (v) => { try { localStorage.setItem('acordesVelocidade', JSON.stringify(v === 1 ? 1 : 2)); } catch { /* sem armazenamento */ } };

/** Quantos valores por segundo tem o contorno do volume: 20, ou menos nas músicas longas (no máximo 20 000 valores). */
export const ondaPorSegundo = (duracao) => Math.max(1, Math.min(20, Math.floor(20000 / Math.max(1, duracao))));
/** O contorno do volume ao longo da música (para desenhar a linha de som): ps valores por segundo, de 0 a 99. */
export function ondaDe(x, { amostraEm = (t) => t * SR_MOTOR, duracao = x.length / SR_MOTOR } = {}, ps = ondaPorSegundo(duracao)) {
  const v = [], passo = 1 / ps;
  for (let k = 0; k * passo < duracao; k++) {
    const t = k * passo, a = amostraEm(t), b = amostraEm(Math.min(duracao, t + passo));
    if (a == null || b == null || b <= a) { v.push(0); continue; }
    let s = 0, n = 0; for (let i = Math.max(0, Math.round(a)); i < Math.min(x.length, Math.round(b)); i++) { s += x[i] * x[i]; n++; }
    v.push(n ? Math.sqrt(s / n) : 0);
  }
  const alto = [...v].sort((p, q) => p - q)[Math.floor(v.length * 0.98)] || 1;
  return v.map((y) => Math.min(99, Math.round(99 * Math.sqrt(Math.min(1, y / alto)))));
}

/** Os acordes de uma captura (blocos de som e pontos [amostra, tempo do vídeo]) pelo modelo: { linha, onda }. */
async function comMotor(blocos, pontos, srCaptura) {
  const n = blocos.reduce((s, b) => s + b.length, 0);
  if (n < srCaptura * 5) throw new Error('pouco som');
  const off = new OfflineAudioContext(1, Math.ceil(n * SR_MOTOR / srCaptura), SR_MOTOR), buf = off.createBuffer(1, n, srCaptura), d = buf.getChannelData(0);
  let o = 0; for (const b of blocos) { d.set(b, o); o += b.length; }
  const s = off.createBufferSource(); s.buffer = buf; s.connect(off.destination); s.start();
  const x = (await off.startRendering()).getChannelData(0), mapa = mapaDaCaptura(pontos, srCaptura);
  const { linha } = await acordesDoSinal(x, mapa), ondaPs = ondaPorSegundo(mapa.duracao);
  return { linha, onda: ondaDe(x, mapa, ondaPs), ondaPs };
}

/** Um ficheiro de áudio inteiro (AudioBuffer), de uma vez: { linha, batida, onda, duracao, motor }. */
export async function analisarBuffer(orig) {
  const render = async (sr) => {
    const off = new OfflineAudioContext(1, Math.ceil(orig.duration * sr), sr), s = off.createBufferSource();
    s.buffer = orig; s.connect(off.destination); s.start();
    return (await off.startRendering()).getChannelData(0);
  };
  const x22 = await render(22050), batida = batidaDoSinal(x22, 22050);
  try {
    const x = await render(SR_MOTOR), { linha } = await acordesDoSinal(x);
    const ondaPs = ondaPorSegundo(orig.duration);
    return { linha, batida, onda: ondaDe(x, undefined, ondaPs), ondaPs, duracao: orig.duration, motor: 'btc' };
  } catch (err) { // sem o modelo não se analisa: o método antigo enganava-se demasiado para valer a pena
    throw new Error(`o reconhecimento de acordes não arrancou: ${err.message}`);
  }
}

export async function analisarVideo(rel0, { captura = null, velocidade: velPedida = null, aoProgresso = () => {}, aoFim = () => {}, aoErro = () => {} } = {}) {
  let cap = captura;
  const propria = !cap;
  if (propria) { try { cap = await pedirCaptura(); } catch (err) { aoErro(err.message); return null; } }
  const { ctx, an, curto } = cap;
  const dbCurto = new Float32Array(curto.frequencyBinCount), anterior = new Float32Array(curto.frequencyBinCount), ataques = [];
  const p = preparar(ctx.sampleRate, an.fftSize), db = new Float32Array(an.frequencyBinCount), e = { s: new Float32Array(ACORDES.length), atual: 'N', candidato: null, vezes: 0, longo: new Float32Array(12) };
  const r = rel0, linha = [], velocidade = r.velocidade() || 1, srCaptura = ctx.sampleRate, blocos = [], pontos = [];
  let fim = false, nAmostras = 0;
  const terminar = (ok) => {
    if (fim) return; fim = true;
    cap.sp.onaudioprocess = null;
    if (propria) cap.fechar();
    r.mudarVelocidade(velocidade); r.pausar(); r.irPara(0);
    if (!ok) return;
    const batida = estimarBatida(ataques);
    aoProgresso(1);
    // o som capturado passa pelo modelo e depois deixa de existir; se o modelo falhar, diz-se e não se guarda nada (o
    // método antigo, que corre durante a captura, enganava-se demasiado para ficar no arquivo)
    comMotor(blocos, pontos, srCaptura).then(({ linha: nova, onda, ondaPs }) => aoFim(nova, batida, { onda, ondaPs, motor: 'btc', antiga: linha }))
      .catch((err) => { console.warn('Motor dos acordes indisponível.', err); aoErro(/content security|wasm|webassembly|compile/i.test(err.message)
        ? `O browser não deixou arrancar o reconhecimento de acordes: o servidor deste site (${location.host}) está desatualizado; na cópia local, reinicie o scripts/servidor.py. (${err.message.slice(0, 160)})`
        : `Os acordes não foram reconhecidos (${err.message}). Recarregue a página (Ctrl+Shift+R) e tente outra vez.`); })
      .finally(() => { blocos.length = 0; });
  };
  cap.stream.getAudioTracks()[0].onended = () => { if (!fim) { terminar(false); aoErro('A partilha do som acabou antes do fim.'); } };
  r.irPara(0);
  const vel = velPedida || velocidadeAnalise(), a2 = vel === 2 && await r.mudarVelocidade(2); // o SoundCloud não deixa acelerar: aí analisa-se à velocidade normal
  if (!a2) await r.mudarVelocidade(1);
  r.tocar();
  cap.sp.onaudioprocess = (ev) => {
    an.getFloatFrequencyData(db);
    let energia = 0;
    for (let i = 0; i < db.length; i++) { const v = db[i] > -140 ? 10 ** (db[i] / 20) : 0; p.lin[i] = v; energia += v * v; }
    aoProgresso(r.tempo() / (r.duracao() || 1));
    if (!r.aTocar()) return;
    // o som deste bloco, só em memória, e o instante do vídeo em que acaba (para o modelo, no fim)
    const bloco = ev.inputBuffer.getChannelData(0);
    blocos.push(new Float32Array(bloco)); nAmostras += bloco.length;
    pontos.push([nAmostras, Math.max(0, r.tempo() - 0.03 * (a2 ? 2 : 1))]);
    curto.getFloatFrequencyData(dbCurto);
    ataques.push({ t: Math.max(0, r.tempo() - 0.03 * (a2 ? 2 : 1)), f: fluxo(dbCurto, anterior, true) });
    const novo = passo(e, cromaDe(p), energia);
    if (!novo) return;
    const t = Math.max(0, r.tempo() - 0.3 * (a2 ? 2 : 1)); // a janela e a suavização atrasam ≈ 0,3 s de música
    if (!linha.length || linha[linha.length - 1].a !== novo) linha.push({ t: +t.toFixed(2), a: novo });
  };
  return { parar: () => terminar(false), acabou: () => terminar(true) };
}

// ---- um sinal inteiro (um ficheiro de áudio de quem ouve, já em memória): analisa-se de uma vez, sem esperar pela música
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { let x = re[i]; re[i] = re[j]; re[j] = x; x = im[i]; im[i] = im[j]; im[j] = x; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), meio = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < meio; j++) {
        const a = i + j, b = a + meio, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const x = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = x;
      }
    }
  }
}
/** Acordes de um sinal mono x (Float32Array) a sr Hz: [{ t, a }]. */
export function analisarSinal(x, sr) {
  const N = sr > 30000 ? 16384 : 8192, PASSO = Math.round(sr * 0.1), p = preparar(sr, N), re = new Float32Array(N), im = new Float32Array(N);
  const jan = Float32Array.from({ length: N }, (_, i) => 0.42 - 0.5 * Math.cos(2 * Math.PI * i / N) + 0.08 * Math.cos(4 * Math.PI * i / N));
  const e = { s: new Float32Array(ACORDES.length), atual: 'N', candidato: null, vezes: 0, longo: new Float32Array(12) }, linha = [];
  for (let o = 0; o + N <= x.length; o += PASSO) {
    for (let i = 0; i < N; i++) { re[i] = x[o + i] * jan[i]; im[i] = 0; }
    fft(re, im);
    let energia = 0;
    for (let k = 0; k < N / 2; k++) { const v = Math.hypot(re[k], im[k]) / N; p.lin[k] = v; energia += v * v; }
    const novo = passo(e, cromaDe(p), energia);
    if (novo && (!linha.length || linha[linha.length - 1].a !== novo)) linha.push({ t: +((o + N / 2) / sr).toFixed(2), a: novo });
  }
  linha.batida = batidaDoSinal(x, sr);
  return linha;
}

// ---- andamento: os ataques das notas (subida da energia do espetro, em janelas curtas) → periodicidade (autocorrelação,
// com preferência pelos andamentos habituais) → o tempo do primeiro batimento. Guardam-se só { bpm, fase }.
function fluxo(espetro, anterior, emDb) {
  let f = 0;
  const ate = Math.min(espetro.length, Math.round(espetro.length * 0.4)); // até ≈ 9 kHz
  for (let k = 2; k < ate; k++) {
    const v = Math.log1p(100 * (emDb ? (espetro[k] > -140 ? 10 ** (espetro[k] / 20) : 0) : espetro[k]));
    if (v > anterior[k]) f += v - anterior[k];
    anterior[k] = v;
  }
  return f;
}
export function estimarBatida(ataques) {
  if (ataques.length < 60) return null;
  const PASSO = 0.05, fim = ataques[ataques.length - 1].t, n = Math.floor(fim / PASSO);
  if (n < 200) return null;
  const env = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) { const t = i * PASSO; while (j < ataques.length - 1 && ataques[j + 1].t <= t) j++; env[i] = ataques[j].f; }
  // só as subidas acima da média local contam
  const lisa = env.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 20); k < Math.min(n, i + 20); k++) { s += env[k]; c++; } return s / c; });
  const o = env.map((v, i) => Math.max(0, v - lisa[i]));
  let melhor = null;
  for (let bpm = 50; bpm <= 200; bpm += 0.5) {
    const lag = 60 / bpm / PASSO;
    let s = 0;
    for (let i = 0; i + lag * 2 < n; i++) { const a = Math.round(i + lag), b = Math.round(i + 2 * lag); s += o[i] * (o[a] + 0.5 * o[b]); }
    s *= Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.7) ** 2); // preferência pelos andamentos à volta de 110
    if (!melhor || s > melhor.s) melhor = { s, bpm };
  }
  const per = 60 / melhor.bpm / PASSO;
  let fase = 0, maxS = -1;
  for (let f0 = 0; f0 < per; f0 += 0.5) { let s = 0; for (let x = f0; x < n; x += per) s += o[Math.round(x)] || 0; if (s > maxS) { maxS = s; fase = f0; } }
  return { bpm: Math.round(melhor.bpm * 10) / 10, fase: Math.round(fase * PASSO * 100) / 100 };
}
function batidaDoSinal(x, sr) {
  const N = 1024, PASSO = Math.round(sr * 0.025), re = new Float32Array(N), im = new Float32Array(N), anterior = new Float32Array(N / 2), mag = new Float32Array(N / 2), ataques = [];
  for (let o = 0; o + N <= x.length; o += PASSO) {
    for (let i = 0; i < N; i++) { re[i] = x[o + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < N / 2; k++) mag[k] = Math.hypot(re[k], im[k]) / N;
    ataques.push({ t: (o + N / 2) / sr, f: fluxo(mag, anterior, false) });
  }
  return estimarBatida(ataques);
}

// ---- ritmo harmónico: na Canção de Coimbra muda-se de acorde, em regra, uma vez por compasso, no máximo duas (indicação
// do fundador, 14-11-2026). A análise ouve muito mais mudanças (notas de passagem, ornamentos da guitarra), por isso o que se
// mostra é, em cada compasso, o acorde que mais soou; o compasso só se divide quando as duas metades têm, com clareza,
// acordes diferentes. Mostram-se só os acordes simples (maior, menor, diminuto) e a sétima quando domina; os raros (7M,
// sus4, aumentado, m7) e as inversões contam para o acorde simples da mesma família. O arquivo guarda a análise inteira: isto
// é só a forma de a mostrar, e a página deixa ver tudo.
const FAMILIA = { '': '', 7: '', maj7: '', sus4: '', aug: '', m: 'm', m7: 'm', dim: 'dim' };
const familia = (a) => { if (!a || a === 'N') return 'N'; const [r, resto] = a.split('|'); return `${r}|${FAMILIA[resto.split('/')[0]] ?? ''}`; };
// as famílias de acordes de uma tonalidade, com as dominantes secundárias habituais (Ré7, Mi7, Lá7 em Dó maior; Fá#7 e
// Mi maior em Mi menor…); as de fora pesam menos quando disputam um compasso
function familiasDaTonalidade(k) {
  if (!k) return null;
  const graus = k.menor ? [[0, 'm'], [3, ''], [5, 'm'], [5, ''], [7, ''], [7, 'm'], [8, ''], [10, ''], [2, 'dim'], [2, ''], [0, '']]
    : [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [11, 'dim'], [2, ''], [4, ''], [9, ''], [5, 'm']];
  return new Set(graus.map(([g, t]) => `${(k.r + g) % 12}|${t}`));
}

/** Um a dois acordes por compasso. linha [{ t, a }] → { linha, batida }: a batida devolvida é a dos compassos usados (o
 *  andamento conta-se a meio quando o compasso duraria menos de 2 s, e o início do compasso é onde as mudanças caem). */
export function simplificar(linha, batida, { tempos = 4, duracao = 0 } = {}) {
  const fimTotal = Math.max(duracao || 0, linha.length ? linha[linha.length - 1].t + 2 : 0), segs = [];
  linha.forEach((x, k) => { const t1 = k + 1 < linha.length ? linha[k + 1].t : fimTotal; if (t1 > x.t) segs.push({ t0: x.t, t1, a: x.a, f: familia(x.a) }); });
  if (!segs.length) return { linha: [], batida };
  const passo = batida?.bpm ? 60 / batida.bpm : 0.25;
  let per = batida?.bpm ? 60 / batida.bpm : 0.6;
  while (per * tempos < 2) per *= 2;
  const comp = per * tempos, daTonalidade = familiasDaTonalidade(tonalidadeDe(linha));
  const peso = (f) => (!daTonalidade || f === 'N' || daTonalidade.has(f) ? 1 : 0.55);
  const somar = (a, b, filtro) => {
    const m = new Map();
    for (const s of segs) {
      if (s.t1 <= a) continue; if (s.t0 >= b) break; if (filtro && s.f !== filtro) continue;
      const k = filtro ? s.a : s.f; m.set(k, (m.get(k) || 0) + (Math.min(b, s.t1) - Math.max(a, s.t0)) * (filtro ? 1 : peso(s.f)));
    }
    return m;
  };
  const melhor = (m) => { let f = null, d = 0; for (const [k, v] of m) if (v > d) { f = k; d = v; } return { f, d }; };
  // onde começa o compasso: das posições possíveis (de tempo a tempo), a que deixa cada compasso mais «limpo»
  let inicio = 0, maxLimpo = -1;
  for (let k = 0; k * passo < comp - 1e-6; k++) {
    const o = ((batida?.fase || 0) + k * passo) % comp;
    let limpo = 0; for (let x = o - comp; x < fimTotal; x += comp) limpo += melhor(somar(Math.max(0, x), x + comp)).d;
    if (limpo > maxLimpo) { maxLimpo = limpo; inicio = o; }
  }
  // o nome de cada troço: o acorde simples da família, com sétima quando ela soou em metade do tempo ou mais
  const rotulo = (f, a, b) => {
    if (f === 'N') return 'N';
    const [r, t] = f.split('|');
    if (t !== '') return f;
    let tot = 0, comSetima = 0;
    for (const [lab, d] of somar(a, b, f)) { tot += d; if (lab.split('|')[1].split('/')[0] === '7') comSetima += d; }
    return comSetima >= 0.5 * tot ? `${r}|7` : f;
  };
  const saida = [], por = (t, a) => { if (!saida.length || saida[saida.length - 1].a !== a) saida.push({ t: +t.toFixed(2), a }); };
  for (let x = inicio - comp; x < fimTotal; x += comp) {
    const a = Math.max(0, x), b = Math.min(fimTotal, x + comp), meio = Math.max(a, x + comp / 2);
    if (b - a < 0.05) continue;
    const todo = melhor(somar(a, b)), h1 = melhor(somar(a, meio)), h2 = melhor(somar(meio, b));
    if (h1.f && h2.f && h1.f !== h2.f && h1.d + h2.d - todo.d > 0.2 * (b - a)) { por(a, rotulo(h1.f, a, meio)); por(meio, rotulo(h2.f, meio, b)); }
    else if (todo.f) por(a, rotulo(todo.f, a, b));
  }
  return { linha: saida, batida: batida ? { bpm: Math.round(600 / per) / 10, fase: Math.round(inicio * 100) / 100 } : null };
}

// ---- digitação: uma posição tocável para cada acorde, enquanto não houver as posições habituais (o fundador ofereceu-se
// para as indicar). Afinações da corda de cima (a mais aguda) para a de baixo: com os nomes de Coimbra, os nomes com que se
// toca; sem eles, as notas como soam. As posições dos dedos são as mesmas.
export const AFINACOES = {
  guitarra: { coimbra: [11, 9, 4, 11, 9, 2], real: [9, 7, 2, 9, 7, 0], nome: 'Guitarra de Coimbra' },
  viola: { coimbra: [4, 11, 7, 2, 9, 4], real: [2, 9, 5, 0, 7, 2], nome: 'Viola' },
};
/** Posição mais fácil para o acorde mostrado { r, t }: { trastes: [por corda, de cima para baixo; -1 = não se toca] }. */
export const posicao = (m, instrumento, coimbra, capo = 0) => posicoes(m, instrumento, coimbra, capo, 1)[0] || null;

/** As n posições mais fáceis (diferentes entre si), da mais fácil para a mais difícil. Com capotraste, procura as do
 *  acorde (r − capo) e soma o capotraste às casas. */
export function posicoes(m, instrumento, coimbra, capo = 0, n = 4) {
  if (!m) return [];
  const cordas = AFINACOES[instrumento][coimbra ? 'coimbra' : 'real'], raiz = (m.r - capo + 120) % 12, notas = TIPOS[m.t].map((i) => (raiz + i) % 12);
  const noBaixo = m.b !== undefined ? (m.b - capo + 120) % 12 : raiz; // invertido: o baixo é a nota indicada
  // primeiro as habituais, ensinadas pelo fundador (site/js/digitacoes.js), só quando os nomes das cordas são os de tocar
  const ensinadas = coimbra ? (DIGITACOES[instrumento]?.[`${raiz}|${m.t}${m.b !== undefined ? `/${noBaixo}` : ''}`] || []) : [];
  const habituais = ensinadas.map((p) => ({ trastes: p.casas.map((f) => (f >= 0 ? f + capo : -1)), capo, ...(p.dedos ? { dedos: p.dedos } : {}), habitual: true }));
  const todas = new Map();
  for (let ini = 0; ini <= 9; ini++) {
    const trastes = cordas.map((solta) => {
      const op = [];
      if (ini <= 1 && notas.includes(solta)) op.push(0);
      for (let f = Math.max(1, ini); f <= ini + 3; f++) if (notas.includes((solta + f) % 12)) op.push(f);
      return op.length ? op[0] : -1;
    });
    // o baixo: a corda mais grave tocada tem de dar a fundamental; as de baixo dela não se tocam
    for (let k = cordas.length - 1; k >= 0; k--) { if (trastes[k] < 0) continue; if ((cordas[k] + trastes[k]) % 12 === noBaixo) break; trastes[k] = -1; }
    const tocadas = trastes.filter((f) => f >= 0), soam = new Set(trastes.map((f, k) => (f >= 0 ? (cordas[k] + f) % 12 : -1)).filter((x) => x >= 0));
    if (tocadas.length < 3) continue;
    const pis = tocadas.filter((f) => f > 0), alcance = pis.length ? Math.max(...pis) - Math.min(...pis) : 0;
    const nota = tocadas.length * 2 + (notas.every((x) => soam.has(x)) ? 6 : 0) - ini * 0.6 - alcance * 0.8;
    const k = trastes.join(',');
    if (!todas.has(k) || todas.get(k).nota < nota) todas.set(k, { nota, trastes });
  }
  const sugeridas = [...todas.values()].sort((a, b) => b.nota - a.nota)
    .map((x) => ({ trastes: x.trastes.map((f) => (f >= 0 ? f + capo : -1)), capo }))
    .filter((p) => !habituais.some((h) => h.trastes.join() === p.trastes.join()));
  return [...habituais, ...sugeridas].slice(0, Math.max(n, habituais.length));
}

// ---- tonalidade: a que melhor explica as notas dos acordes, pesadas pelo tempo de cada um (perfis de Krumhansl)
export function tonalidadeDe(linha) {
  const h = new Float32Array(12);
  linha.forEach((x, i) => {
    if (x.a === 'N') return;
    const [r, resto] = x.a.split('|'), t = resto.split('/')[0], dur = (linha[i + 1]?.t ?? x.t + 2) - x.t;
    (TIPOS[t] || TIPOS['']).forEach((iv, k) => { h[(+r + iv) % 12] += dur * (k === 0 ? 1.5 : 1); });
  });
  if (!h.some(Boolean)) return null;
  let best = -2, k = null;
  for (let r = 0; r < 12; r++) for (const [perfil, menor] of [[KK_MAIOR, false], [KK_MENOR, true]]) {
    let sxy = 0, sx = 0, sy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < 12; i++) { const x = h[(i + r) % 12], y = perfil[i]; sxy += x * y; sx += x; sy += y; sxx += x * x; syy += y * y; }
    const cor = (12 * sxy - sx * sy) / Math.sqrt((12 * sxx - sx * sx) * (12 * syy - sy * sy) || 1);
    if (cor > best) { best = cor; k = { r, menor }; }
  }
  return k;
}
export function nomeTonalidade(k, { tom = 0, coimbra = true, letras = false } = {}) {
  if (!k) return '';
  const r = (k.r + tom + (coimbra ? 2 : 0) + 120) % 12;
  return `${(letras ? NOMES_EN : NOMES_PT)[r]} ${k.menor ? 'menor' : 'maior'}`;
}

// ---- ouvir uma posição: na guitarra de Coimbra, as cordas soltas gravadas pelo fundador (site/som/guitarra/n.mp3, a n.ª
// ordem), mais depressa para cada casa; na viola, as cordas soltas gravadas em site/som/viola/n.mp3 quando existirem
// (a n.ª corda, na afinação de Coimbra: ré, lá, fá, dó, sol, ré da 1.ª para a 6.ª, um tom abaixo da viola em tom real) e,
// enquanto não existirem, uma corda sintetizada. Na afinação padrão, tudo soa um tom acima.
const VIOLA_MIDI = [62, 57, 53, 48, 43, 38];
let somCtx = null;
const somCordas = {};
async function cordasGravadas(instrumento) {
  somCordas[instrumento] ||= Promise.all([1, 2, 3, 4, 5, 6].map((n) => fetch(`som/${instrumento}/${n}.mp3`)
    .then((r) => { if (!r.ok) throw new Error('sem gravação'); return r.arrayBuffer(); }).then((b) => somCtx.decodeAudioData(b)))).catch(() => null);
  return somCordas[instrumento];
}
/** Uma corda dedilhada (Karplus-Strong com afinação fina): o ruído do ataque é suavizado e tirado do ponto onde se
 *  dedilha (a 1/6 da corda), a perda por volta dá a duração de cada corda (as graves soam mais tempo) e um filtro passa-tudo
 *  acerta a altura entre amostras. O corpo da viola junta-se ao tocar (filtros em tocarPosicao). */
function cordaSintetizada(midi) {
  const sr = somCtx.sampleRate, f = 440 * 2 ** ((midi - 69) / 12), n = Math.round(sr * 3.5), buf = somCtx.createBuffer(1, n, sr), y = buf.getChannelData(0);
  const P = sr / f, N = Math.max(2, Math.floor(P - 0.5 - 1e-4)), frac = P - 0.5 - N, C = (1 - frac) / (1 + frac);
  const ruido = new Float32Array(N), linhaK = new Float32Array(N), d = Math.max(1, Math.round(N / 6));
  let lp = 0;
  for (let i = 0; i < N; i++) { lp += 0.6 * ((Math.random() * 2 - 1) - lp); ruido[i] = lp; }
  for (let i = 0; i < N; i++) linhaK[i] = ruido[i] - (i >= d ? ruido[i - d] : 0);
  const T60 = Math.max(1.4, 5 - (midi - 38) * 0.11), perda = 10 ** (-3 / (T60 * f));
  let j = 0, antes = 0, apX = 0, apY = 0, max = 0;
  for (let i = 0; i < n; i++) {
    const v = linhaK[j], filtrado = perda * (0.55 * v + 0.45 * antes);
    antes = v;
    const ap = C * filtrado + apX - C * apY; apX = filtrado; apY = ap;
    linhaK[j] = ap; y[i] = v; j = (j + 1) % N;
    max = Math.max(max, Math.abs(v));
  }
  for (let i = 0; i < n; i++) y[i] = (y[i] / (max || 1)) * Math.min(1, i / (sr * 0.002)); // sem estalido no ataque
  return buf;
}
/** Toca uma posição (de cima para baixo, como posicoes devolve), da corda mais grave para a mais aguda.
 *  afinacao: 'coimbra' (um tom abaixo) ou 'padrao'. */
export async function tocarPosicao(pos, instrumento, afinacao = 'coimbra') {
  if (!pos) return;
  somCtx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (somCtx.state === 'suspended') await somCtx.resume();
  const cordas = await cordasGravadas(instrumento), t0 = somCtx.currentTime + 0.03, subir = afinacao === 'padrao' ? 2 : 0;
  // o corpo do instrumento (só na corda sintetizada): ressonâncias graves e agudos mais suaves
  let saida = somCtx.destination;
  if (!cordas) {
    const corpo1 = somCtx.createBiquadFilter(), corpo2 = somCtx.createBiquadFilter(), agudos = somCtx.createBiquadFilter();
    corpo1.type = 'peaking'; corpo1.frequency.value = 105; corpo1.Q.value = 1.4; corpo1.gain.value = 5;
    corpo2.type = 'peaking'; corpo2.frequency.value = 230; corpo2.Q.value = 1.6; corpo2.gain.value = 3;
    agudos.type = 'highshelf'; agudos.frequency.value = 3200; agudos.gain.value = -7;
    corpo1.connect(corpo2); corpo2.connect(agudos); agudos.connect(somCtx.destination);
    saida = corpo1;
  }
  [...pos.trastes].map((f, k) => ({ f, k })).reverse().forEach(({ f, k }, i) => {
    if (f < 0) return;
    const src = somCtx.createBufferSource(), g = somCtx.createGain(), p = somCtx.createStereoPanner();
    if (cordas) { src.buffer = cordas[k]; src.playbackRate.value = 2 ** ((f + subir) / 12); g.gain.value = 0.55; }
    else { src.buffer = cordaSintetizada(VIOLA_MIDI[k] + f + subir); g.gain.value = 0.3; }
    p.pan.value = (2.5 - k) * 0.08;
    src.connect(g); g.connect(p); p.connect(saida); src.start(t0 + i * 0.04);
  });
}
