// Experiência (caminho B): reconhecer os acordes de uma música no próprio browser.
//
// Duas maneiras de ouvir:
//  - um vídeo do YouTube: o leitor é de outro site e a página não lhe pode ouvir o som; por isso ouve-se este separador
//    (getDisplayMedia, com licença de quem ouve: Chrome e Edge no computador) ou o microfone, em tempo real (no máximo a 2×,
//    o limite do leitor). Nada se descarrega: o som só passa pela análise, em memória.
//  - um ficheiro de áudio de quem ouve (gravação própria, CD, compra): analisa-se inteiro em segundos, sem sair deste
//    computador, e toca-se aqui com os acordes.
// O que fica é a lista de acordes de cada vídeo ou ficheiro, no armazenamento local deste browser.
//
// Análise: espetro → croma (energia de cada uma das 12 notas, de lá1 a si6, só os picos) e croma do grave → comparação
// com acordes maiores, menores e de sétima, com preferência pelos da tonalidade (perfis de Krumhansl) → suavização no
// tempo (só muda de acorde quando o novo ganha em dois quadros seguidos).
//
// Nomes de Coimbra: a guitarra e a viola de Coimbra estão «em Si♭». Os tocadores dão às notas os nomes de sempre, mas o
// que soa é um tom abaixo (um Ré tocado soa Dó): por omissão, mostra-se o acorde ouvido mais um tom (indicação do fundador).

const $ = (s) => document.querySelector(s);
const NOMES_PT = ['Dó', 'Dó#', 'Ré', 'Mi♭', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Si♭', 'Si'];
const NOMES_EN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
const TIPOS = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10] };
const PESOS = [1, 0.9, 0.85, 0.6];
const ACORDES = []; // { r: fundamental, t: tipo, v: vetor de 12 normalizado }
for (let r = 0; r < 12; r++) for (const [t, iv] of Object.entries(TIPOS)) {
  const v = new Float32Array(12); iv.forEach((i, k) => { v[(r + i) % 12] = PESOS[k]; });
  const n = Math.hypot(...v); for (let i = 0; i < 12; i++) v[i] /= n;
  ACORDES.push({ r, t, v });
}
const KK_MAIOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MENOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const TOCAR = 1; // o mesmo número que YT.PlayerState.PLAYING

let yt = null, player = null, chaveAtual = '', tom = 0, letras = false, coimbra = true;
let linha = [];            // [{ t: segundos, a: 'r|t' ou 'N' }], por ordem
let escuta = null;         // escuta em tempo real: { ctx, stream, an, temporizador, modo, prep, est }

const guardar = () => { try { localStorage.setItem(chaveAtual, JSON.stringify(linha)); } catch {} };
const carregar = (k) => { chaveAtual = k; try { linha = JSON.parse(localStorage.getItem(k) || '[]'); } catch { linha = []; } desenharFita(); };
const idDe = (u) => (u.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/) || [])[1] || (/^[A-Za-z0-9_-]{11}$/.test(u) ? u : '');
const estado = (t) => { $('#estado').textContent = t; };
const progresso = (f) => { $('#progresso').style.width = `${(100 * f).toFixed(1)}%`; };

function nome(a) {
  if (!a || a === 'N') return '—';
  const [r, t] = a.split('|'), nomes = letras ? NOMES_EN : NOMES_PT;
  return nomes[(+r + tom + (coimbra ? 2 : 0) + 120) % 12] + (t === 'm' ? (letras ? 'm' : ' m') : t === '7' ? '7' : '');
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---- acordes guardados no arquivo, para todos (online/api/acordes.js; na cópia local, scripts/servidor.py). Decisão do
// fundador: a primeira análise de quem visita fica logo para os outros, marcada «por rever» até um editor a rever.
let videoAtual = '';
function mostrarOrigem(r) {
  const el = $('#origem');
  if (!r?.linha) { el.hidden = true; return; }
  el.hidden = false; el.classList.toggle('revisto', r.estado === 'revisto');
  const quando = (r.em || '').slice(0, 10);
  el.textContent = r.estado === 'revisto' ? `Acordes revistos${r.por ? ` por ${r.por}` : ''} · ${quando}`
    : r.origem === 'humana' ? `Acordes corrigidos${r.por ? ` por ${r.por}` : ''}, por rever · ${quando}` : `Análise automática, por rever · ${quando}`;
}
async function abrirVideo(id) {
  videoAtual = id; carregar(`acordes:${id}`); mostrarOrigem(null);
  try {
    const r = await (await fetch(`/api/acordes?chave=youtube:${id}`)).json();
    if (videoAtual !== id || !r?.linha?.length) return;
    linha = r.linha.map(([t, a]) => ({ t, a })); guardar(); desenharFita(); mostrarOrigem(r);
    estado('Estes acordes já estavam guardados no arquivo: toque o vídeo.');
  } catch { /* sem servidor: fica o que este browser guardou */ }
}
async function enviarAnalise() {
  if (player !== yt || !videoAtual || !linha.some((x) => x.a !== 'N')) return;
  try {
    const r = await (await fetch('/api/acordes', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chave: `youtube:${videoAtual}`, linha: linha.map((x) => [x.t, x.a]), cobertura: Math.max(...linha.map((x) => x.t)) }) })).json();
    if (r.erro) { estado(r.erro); return; }
    mostrarOrigem(r);
    if (!r.guardado) { linha = r.linha.map(([t, a]) => ({ t, a })); guardar(); desenharFita(); estado('Já havia acordes guardados para este vídeo: ficam esses.'); }
    else estado('Acordes guardados no arquivo: quem abrir este vídeo já os vê.');
  } catch { estado('Não foi possível guardar no arquivo; ficaram neste browser.'); }
}

// ---- as fontes: o leitor do YouTube, ou um ficheiro (com a mesma interface)
function iniciar() {
  yt = player = new YT.Player('leitor', {
    videoId: idDe($('#url').value), playerVars: { rel: 0, playsinline: 1 },
    events: { onReady: () => abrirVideo(yt.getVideoData().video_id || idDe($('#url').value)),
      onStateChange: (e) => { if (e.data === YT.PlayerState.ENDED && escuta?.modo === 'rapida') parar('Análise acabada. Toque o vídeo: os acordes aparecem à medida que a música corre.'); } },
  });
}
if (window.YT && YT.Player) iniciar(); else window.onYouTubeIframeAPIReady = iniciar;
const audio = $('#audio');
const doFicheiro = {
  getCurrentTime: () => audio.currentTime, getPlaybackRate: () => audio.playbackRate, getDuration: () => audio.duration || 0,
  getPlayerState: () => (audio.paused ? 2 : TOCAR), setPlaybackRate: (v) => { audio.playbackRate = v; },
  playVideo: () => audio.play(), pauseVideo: () => audio.pause(), seekTo: (s) => { audio.currentTime = s; },
};
function usarYoutube() { player = yt; $('.leitor').hidden = false; audio.hidden = true; audio.pause(); $('#rapida').disabled = false; }
function usarFicheiro() { yt?.pauseVideo?.(); player = doFicheiro; $('.leitor').hidden = true; audio.hidden = false; $('#rapida').disabled = true; }

$('#f').onsubmit = (e) => {
  e.preventDefault(); const id = idDe($('#url').value.trim()); if (!id || !yt) return;
  parar(); usarYoutube(); yt.loadVideoById(id); estado('Vídeo aberto.'); abrirVideo(id);
};
$('#velocidade').onchange = () => player?.setPlaybackRate(+$('#velocidade').value);
const mostrarTom = () => { $('#tom').textContent = tom > 0 ? `+${tom}` : tom; desenharFita(); desenharBraco(); };
$('#menos').onclick = () => { tom--; mostrarTom(); };
$('#mais').onclick = () => { tom++; mostrarTom(); };
$('#letras').onchange = () => { letras = $('#letras').checked; desenharFita(); desenharBraco(); };
$('#coimbra').onchange = () => { coimbra = $('#coimbra').checked; desenharFita(); desenharBraco(); };
$('#apagar').onclick = () => { linha = []; guardar(); desenharFita(); estado('Acordes apagados.'); };

// ---- análise (a mesma para a escuta em tempo real e para os ficheiros)
function preparar(sr, n) {
  const hz = sr / n, bins = [];
  for (let k = Math.ceil(52 / hz); k < Math.min(n / 2, 2100 / hz); k++) {
    const f = k * hz, midi = 69 + 12 * Math.log2(f / 440), d = Math.abs(midi - Math.round(midi));
    if (d > 0.4) continue;
    bins.push({ k, pc: ((Math.round(midi) % 12) + 12) % 12, w: Math.cos(Math.PI * d) ** 2, grave: f < 260, lado: Math.max(2, Math.round(f * 0.05 / hz)) });
  }
  return { bins, lin: new Float32Array(n / 2), acum: new Float64Array(n / 2 + 1) };
}
const novoEstado = () => ({ s: new Float32Array(ACORDES.length), atual: 'N', candidato: null, vezes: 0, longo: new Float32Array(12) });
/** p.lin já tem as magnitudes; devolve { croma, grave, max } (só os picos: o que passa a média à volta, ≈ meio tom). */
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
/** Um quadro: devolve o acorde novo quando muda ('r|t' ou 'N'), ou null. */
function passo(e, { croma, grave, max }, energia) {
  if (energia < 1e-7 || max <= 0) { if (e.atual === 'N') return null; e.atual = 'N'; return 'N'; }
  const c = croma.map((x) => x / max), norma = Math.hypot(...c), maxG = Math.max(...grave);
  for (let i = 0; i < 12; i++) e.longo[i] = e.longo[i] * 0.985 + c[i] * 0.015;
  const prefer = tonalidade(e.longo);
  let melhor = 0;
  ACORDES.forEach((ac, i) => {
    let s = 0; for (let k = 0; k < 12; k++) s += ac.v[k] * c[k];
    s = s / norma - (ac.t === '7' ? 0.015 : 0) + (maxG > 0 ? 0.1 * grave[ac.r] / maxG : 0) + (prefer.has(i) ? 0.04 : 0);
    e.s[i] = e.s[i] * 0.6 + s * 0.4;
    if (e.s[i] > e.s[melhor]) melhor = i;
  });
  const novo = e.s[melhor] > 0.62 ? `${ACORDES[melhor].r}|${ACORDES[melhor].t}` : 'N';
  if (novo === e.atual) { e.candidato = null; return null; }
  if (novo === e.candidato) e.vezes++; else { e.candidato = novo; e.vezes = 1; }
  if (e.vezes >= 2) { e.atual = novo; e.candidato = null; return novo; }
  return null;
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
    const [r0, m] = ch.split('|'), r = +r0, menor = m === 'true', prefer = new Set(), idx = (q, t) => ACORDES.findIndex((a) => a.r === q % 12 && a.t === t);
    const graus = menor ? [[0, 'm'], [3, ''], [5, 'm'], [7, ''], [7, '7'], [8, ''], [10, ''], [2, '7']] : [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [7, '7'], [9, 'm'], [2, '7'], [4, '7'], [9, '7']];
    for (const [g, t] of graus) prefer.add(idx(r + g, t));
    PREFER.set(ch, prefer);
  }
  return PREFER.get(ch);
}
function registar(sessao, t, a) {
  // no troço que esta escuta já ouviu, o que ela ouve substitui o que lá estava de escutas anteriores
  sessao.inicio = Math.min(sessao.inicio, t);
  linha = linha.filter((x) => x.s === sessao.id || x.t < sessao.inicio || x.t > t);
  const antes = linha.filter((x) => x.t <= t).pop();
  if (antes && antes.a === a) return;
  linha.push({ t: +t.toFixed(2), a, s: sessao.id }); linha.sort((x, y) => x.t - y.t);
}

// ---- tempo real: este separador (com ou sem som nas colunas) ou o microfone
async function ouvir(modo) {
  if (!player) return;
  parar();
  let stream;
  try {
    if (modo === 'micro') stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    else stream = await navigator.mediaDevices.getDisplayMedia({
      video: true, preferCurrentTab: true, selfBrowserSurface: 'include', systemAudio: 'exclude',
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: modo === 'rapida' },
    });
  } catch { estado('Sem licença para ouvir. Escolha «Este separador» e marque «Partilhar também o áudio do separador».'); return; }
  stream.getVideoTracks().forEach((t) => t.stop());
  if (!stream.getAudioTracks().length) { estado('A partilha veio sem som: marque «Partilhar também o áudio do separador».'); return; }
  const ctx = new AudioContext(), an = ctx.createAnalyser();
  an.fftSize = 16384; an.smoothingTimeConstant = 0;
  ctx.createMediaStreamSource(stream).connect(an);
  escuta = { ctx, stream, an, modo, prep: preparar(ctx.sampleRate, an.fftSize), db: new Float32Array(an.frequencyBinCount), est: novoEstado(),
    sessao: { id: Date.now(), inicio: player.getCurrentTime() }, n: 0 };
  stream.getAudioTracks()[0].onended = () => parar('A partilha do som acabou.');
  if (modo === 'rapida') { player.seekTo(0, true); player.setPlaybackRate(2); escuta.sessao.inicio = 0; }
  player.playVideo();
  escuta.temporizador = setInterval(analisarAoVivo, 90);
  $('#parar').disabled = false;
  estado(modo === 'rapida' ? 'A analisar o vídeo a 2× (o máximo do leitor do YouTube)…' : modo === 'micro' ? 'A ouvir pelo microfone…' : 'A ouvir este separador…');
}
function analisarAoVivo() {
  const e = escuta, p = e.prep;
  e.an.getFloatFrequencyData(e.db);
  let energia = 0;
  for (let i = 0; i < e.db.length; i++) { const v = e.db[i] > -140 ? 10 ** (e.db[i] / 20) : 0; p.lin[i] = v; energia += v * v; }
  const q = cromaDe(p);
  desenharCroma(q.croma, q.max);
  if (e.modo === 'rapida') progresso(player.getCurrentTime() / (player.getDuration() || 1));
  if (player.getPlayerState() !== TOCAR) return;
  const t = Math.max(0, player.getCurrentTime() - 0.3 * player.getPlaybackRate()); // a janela e a suavização atrasam ≈ 0,3 s
  const novo = passo(e.est, q, energia);
  if (novo) { registar(e.sessao, t, novo); if (++e.n % 8 === 0) guardar(); }
}
function parar(msg) {
  if (!escuta) return;
  clearInterval(escuta.temporizador); escuta.stream.getTracks().forEach((t) => t.stop()); escuta.ctx.close();
  if (escuta.modo === 'rapida') { player.setPlaybackRate(+$('#velocidade').value); player.pauseVideo(); player.seekTo(0, true); }
  escuta = null; guardar(); desenharFita(); $('#parar').disabled = true; progresso(0);
  if (msg) estado(msg);
  enviarAnalise();
}
$('#rapida').onclick = () => ouvir('rapida');
$('#parar').onclick = () => parar('Parado.');

// ---- ficheiro: analisa-se inteiro, já, sem esperar pelo tempo da música
function fft(re, im) { // FFT complexa no lugar (n potência de 2)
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
async function analisarFicheiro(f) {
  parar(); usarFicheiro();
  audio.src = URL.createObjectURL(f); audio.preservesPitch = true;
  carregar(`ficheiro:${f.name}:${f.size}`);
  if (linha.length) { estado(`«${f.name}»: acordes já analisados antes. Toque para os ver.`); return; }
  estado(`A ler «${f.name}»…`); progresso(0.02);
  const t0 = performance.now();
  const dados = await f.arrayBuffer();
  const tmp = new AudioContext(), orig = await tmp.decodeAudioData(dados); tmp.close();
  const SR = 22050, N = 8192, PASSO = 2205; // janela de 0,37 s, um quadro a cada 0,1 s
  const off = new OfflineAudioContext(1, Math.ceil(orig.duration * SR), SR), src = off.createBufferSource();
  src.buffer = orig; src.connect(off.destination); src.start();
  const x = (await off.startRendering()).getChannelData(0);
  const p = preparar(SR, N), e = novoEstado(), sessao = { id: Date.now(), inicio: 0 }, re = new Float32Array(N), im = new Float32Array(N);
  const jan = Float32Array.from({ length: N }, (_, i) => 0.42 - 0.5 * Math.cos(2 * Math.PI * i / N) + 0.08 * Math.cos(4 * Math.PI * i / N)); // Blackman, como o AnalyserNode
  linha = [];
  const quadros = Math.max(0, Math.floor((x.length - N) / PASSO));
  for (let q = 0; q < quadros; q++) {
    const o = q * PASSO;
    for (let i = 0; i < N; i++) { re[i] = x[o + i] * jan[i]; im[i] = 0; }
    fft(re, im);
    let energia = 0;
    for (let k = 0; k < N / 2; k++) { const v = Math.hypot(re[k], im[k]) / N; p.lin[k] = v; energia += v * v; }
    const novo = passo(e, cromaDe(p), energia);
    if (novo) registar(sessao, (o + N / 2) / SR, novo);
    if (q % 200 === 0) { progresso(q / quadros); await new Promise((ok) => setTimeout(ok, 0)); }
  }
  progresso(0); guardar(); desenharFita();
  estado(`«${f.name}» analisado em ${((performance.now() - t0) / 1000).toFixed(1)} s (${mmss(orig.duration)} de música). Toque para ver os acordes.`);
}
$('#ficheiro').onchange = () => { const f = $('#ficheiro').files[0]; if (f) analisarFicheiro(f).catch((err) => estado(`Não foi possível ler o ficheiro (${err.message}).`)); };

// ---- mostrar: o acorde agora, o seguinte e a fita
function emQue(t) { let i = -1; for (let k = 0; k < linha.length && linha[k].t <= t; k++) i = k; return i; }
function desenharFita() {
  const t = player?.getCurrentTime?.() || 0, i = emQue(t);
  $('#fita').innerHTML = linha.map((x, k) => `<span class="${k === i ? 'atual' : ''}">${nome(x.a)}<em>${mmss(x.t)}</em></span>`).join('');
  $('#fita').querySelector('.atual')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
let ultimoI = -2;
setInterval(() => {
  if (!player?.getCurrentTime) return;
  const t = player.getCurrentTime(), i = emQue(t);
  $('#agora').textContent = i >= 0 ? nome(linha[i].a) : '—';
  const prox = linha.slice(i + 1).find((x) => x.a !== 'N');
  $('#depois').textContent = prox ? `→ ${nome(prox.a)}` : '';
  $('#quando').textContent = prox ? `em ${Math.max(0, (prox.t - t) / player.getPlaybackRate()).toFixed(1)} s` : '';
  if (i !== ultimoI) { ultimoI = i; desenharFita(); desenharBraco(); }
}, 80);

// ---- o braço: onde estão as notas do acorde atual, na guitarra de Coimbra ou na viola (trastes 0 a 12)
// Afinações, da corda de cima (a mais aguda) para a de baixo. Com os nomes de Coimbra, os nomes com que se toca; sem eles,
// as notas como soam (os instrumentos de Coimbra estão em Si♭: soam um tom abaixo). As posições dos dedos são as mesmas.
const AFINACOES = {
  guitarra: { coimbra: [11, 9, 4, 11, 9, 2], real: [9, 7, 2, 9, 7, 0] },
  viola: { coimbra: [4, 11, 7, 2, 9, 4], real: [2, 9, 5, 0, 7, 2] },
};
const GRAUS = { 0: 'I', 3: '♭III', 4: 'III', 7: 'V', 10: '♭VII' };
let instrumento = 'guitarra';
document.querySelectorAll('.separadores button').forEach((b) => b.addEventListener('click', () => {
  instrumento = b.dataset.inst;
  document.querySelectorAll('.separadores button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  desenharBraco();
}));
function desenharBraco() {
  const svg = $('#braco'), t = player?.getCurrentTime?.() || 0, i = emQue(t), a = i >= 0 ? linha[i].a : null;
  const cordas = AFINACOES[instrumento][coimbra ? 'coimbra' : 'real'], nomes = letras ? NOMES_EN : NOMES_PT;
  const X0 = 58, PASSO = 48, Y0 = 22, DY = 26, traste = (f) => X0 + f * PASSO;
  let s = '';
  for (let f = 0; f <= 12; f++) s += `<line x1="${traste(f)}" y1="${Y0 - 8}" x2="${traste(f)}" y2="${Y0 + 5 * DY + 8}" stroke="${f ? '#6d5a48' : '#e8dcc2'}" stroke-width="${f ? 1.5 : 4}"/>`;
  for (const f of [3, 5, 7, 9, 12]) s += `<text x="${traste(f) - PASSO / 2}" y="172" fill="#8f7d68" font-size="11" text-anchor="middle" font-family="ui-monospace,monospace">${f}</text>`;
  cordas.forEach((_, k) => { s += `<line x1="${X0}" y1="${Y0 + k * DY}" x2="${traste(12)}" y2="${Y0 + k * DY}" stroke="#cfc6b6" stroke-opacity=".75" stroke-width="${1 + k * 0.35}"/>`; });
  let raiz = -1, tipo = '';
  if (a && a !== 'N') { const [r, tp] = a.split('|'); raiz = (+r + tom + (coimbra ? 2 : 0) + 120) % 12; tipo = tp; }
  const notas = raiz < 0 ? [] : TIPOS[tipo].map((iv) => (raiz + iv) % 12);
  cordas.forEach((solta, k) => {
    const y = Y0 + k * DY, grauSolta = (solta - raiz + 12) % 12, naSolta = notas.includes(solta);
    s += `<circle cx="24" cy="${y}" r="11" fill="${naSolta ? (grauSolta === 0 ? '#d2a54e' : '#f1e7cf') : 'none'}" stroke="#8f7d68"/>`
      + `<text x="24" y="${y + 4}" fill="${naSolta ? '#231a12' : '#cfc6b6'}" font-size="10.5" font-weight="600" text-anchor="middle" font-family="system-ui,sans-serif">${nomes[solta]}</text>`;
    for (let f = 1; f <= 12; f++) {
      const pc = (solta + f) % 12; if (!notas.includes(pc)) continue;
      const g = (pc - raiz + 12) % 12, x = traste(f) - PASSO / 2, fund = g === 0;
      s += `<circle cx="${x}" cy="${y}" r="10.5" fill="${fund ? '#d2a54e' : '#f1e7cf'}" stroke="#1f1610" stroke-width="1.5"/>`
        + `<text x="${x}" y="${y + 3.8}" fill="#231a12" font-size="${GRAUS[g].length > 2 ? 8.5 : 10}" font-weight="700" text-anchor="middle" font-family="Georgia,serif">${GRAUS[g]}</text>`;
    }
  });
  if (raiz < 0) s += `<text x="${(X0 + traste(12)) / 2}" y="${Y0 + 2.6 * DY}" fill="#8f7d68" font-size="13" text-anchor="middle" font-family="system-ui,sans-serif">Toque a música para ver as notas do acorde</text>`;
  svg.innerHTML = s;
  svg.setAttribute('aria-label', a && a !== 'N' ? `Notas de ${nome(a)} no braço da ${instrumento === 'guitarra' ? 'guitarra de Coimbra' : 'viola'}` : 'Braço sem acorde');
}
desenharBraco();
const barras = Array.from({ length: 12 }, () => $('#croma').appendChild(document.createElement('i')));
function desenharCroma(c, max) { barras.forEach((b, i) => { b.style.height = `${max > 0 ? Math.round(100 * c[i] / max) : 0}%`; }); }
