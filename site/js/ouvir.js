// Secção «Ouvir e ver» da ficha de pessoa: os discos com som (faixa a faixa, um botão por plataforma), os programas de
// rádio e televisão (abrem no site da RTP) e os outros vídeos e áudios. Só arruma o que as fichas de media dizem.
import { E, visivel, derivarMedia, chaveMedia, dataMedia, anoDoDisco, anoGravacao, FORMATOS } from './estado.js';
import { anoGravacaoHtml } from './leitura.js';
import { html, raw, plural, preferencias, compararPt } from './util.js';
import { marcas } from './citacoes.js';
import { itemCurado, itensDaFaixa, botaoOuvir, cartoesMedia, dadosItem, agruparMedia, capaPequena, AVISO_IDENTIFICACOES } from './componentes.js';
import { tocaAqui } from './leitor.js';

const DISCOS_A_VER = 5; // os outros discos ficam em «Mostrar os outros N discos»

/** Mostrar ou esconder os vídeos e áudios com link morto (preferência do visitante): refaz os índices, sem recarregar a página. */
export function alternarMortos() {
  preferencias.mostrarIndisponiveis = !preferencias.mostrarIndisponiveis;
  try { localStorage.setItem('mostrarIndisponiveis', JSON.stringify(preferencias.mostrarIndisponiveis)); } catch { /* sem armazenamento */ }
  derivarMedia();
}

/** Botão «+ N com link morto» / «Esconder os N com link morto» (só aparece se houver). */
export const botaoMortos = (n, alvo = '') => (n ? html`<button class="botao peq botao-mortos" data-mostrar-mortos="${alvo}"
  title="Vídeos e áudios cujo link já não funciona (assinalados)">${preferencias.mostrarIndisponiveis ? `Esconder os ${n} com link morto` : `+ ${n} com link morto`}</button>` : '');

const semRepetir = (lista, chave) => { const vistos = new Set(); return lista.filter((x) => { const k = chave(x); return !vistos.has(k) && vistos.add(k); }); };
const fontesDe = (media) => semRepetir(media.flatMap((m) => m.fontes || []), (c) => `${c.fonte}|${c.url}|${c.citacao || ''}`);

/** As faixas de um disco com som desta pessoa, pela ordem do disco; os media do disco sem faixa vão no fim. */
function faixasComSom(g, meus) {
  const ids = new Set(meus.map((m) => m.id)), usados = new Set(), linhas = [];
  for (const f of g.faixas || []) {
    const desta = (f.media || []).map((x) => E.por.media[x]).filter((m) => m && visivel(m));
    if (!desta.some((m) => ids.has(m.id))) continue;
    desta.forEach((m) => usados.add(m.id));
    linhas.push({ n: f.n, titulo: f.titulo || E.por.obras[f.obra]?.titulo || desta[0].titulo, obra: f.obra, media: desta });
  }
  for (const m of meus) if (!usados.has(m.id)) linhas.push({ n: '', titulo: m.titulo, obra: m.obras?.length === 1 ? m.obras[0] : '', media: [m] });
  return linhas;
}

function linhaFaixa(l) {
  const itens = semRepetir(l.media, chaveMedia).map(itemCurado);
  const revisto = l.media.every((m) => m.estado_revisao === 'revisto');
  return html`<li><span class="n mono mudo">${l.n || ''}</span>
    <span class="t">${l.obra && E.por.obras[l.obra] ? html`<a href="#/obra/${l.obra}">${l.titulo}</a>` : l.titulo}${marcas(fontesDe(l.media))}${revisto ? html` <span class="selo verde">revisto</span>` : ''}</span>
    <span class="b">${itens.map(botaoOuvir)}</span></li>`;
}

/** Ano do disco: com factos, o ano com as marcas (e «as fontes divergem» à vista); sem eles, o texto curto. */
const anoComMarcas = (g) => (anoGravacao(g)?.factos?.length ? anoGravacaoHtml(g) : anoDoDisco(g));
const metaDisco = (g, funcoes = []) => html`<span class="mudo">${[anoComMarcas(g), FORMATOS[g.formato] || g.formato, g.editora, g.referencia, ...funcoes]
  .filter(Boolean).map((x, i) => html`${i ? ' · ' : ''}${x}`)}</span>`;

/** Disco sem nenhum som catalogado desta pessoa: só o cabeçalho, na mesma lista dos outros. */
const discoSemSom = (g, funcoes) => html`<article class="disco-ouvir sem-som">
  <header><a class="capa-disco" href="#/gravacao/${g.id}" tabindex="-1" aria-hidden="true">${capaPequena(g)}</a><div class="info-disco"><a class="titulo-disco" href="#/gravacao/${g.id}">${g.titulo}</a>
    ${metaDisco(g, funcoes)}</div><span class="sem-som-rotulo">sem som no arquivo</span></header></article>`;

function blocoDisco(g, meus, funcoes = []) {
  const linhas = faixasComSom(g, meus);
  // numa faixa com vários media entram todos (podem ser atuações diferentes): o botão diz quantas faixas e quantos itens
  const porFaixa = linhas.map((l) => itensDaFaixa(l.media.map((m) => m.id))).filter((x) => x.length);
  const ouvir = semRepetir(porFaixa.flat(), (it) => `${it.plataforma}|${it.chave}`);
  const rotuloOuvir = html`▶ Ouvir ${plural(porFaixa.length, 'faixa', 'faixas')}${ouvir.length > porFaixa.length ? html`<span class="rotulo-extra"> (${ouvir.length} vídeos e áudios)</span>` : ''}`;
  const notas = semRepetir(linhas.flatMap((l) => l.media.filter((m) => m.nota).map((m) => [l.titulo, m.nota])), ([, n]) => n);
  // a capa numa coluna à esquerda, ao lado do título e das faixas (no telemóvel, mais pequena, junto ao título)
  return html`<article class="disco-ouvir com-capa">
    <a class="capa-disco" href="#/gravacao/${g.id}" tabindex="-1" aria-hidden="true">${capaPequena(g, 300)}</a>
    <div class="corpo-disco">
    <header><div class="info-disco"><a class="titulo-disco" href="#/gravacao/${g.id}">${g.titulo}</a>
      ${metaDisco(g, funcoes)}</div>
      ${ouvir.length > 1 ? html`<button class="botao peq primario" data-fila="${raw(dadosItem(ouvir))}">${rotuloOuvir}</button>` : ''}</header>
    <ol class="faixas-ouvir">${linhas.map(linhaFaixa)}</ol>
    ${notas.length ? html`<details class="nota-media"><summary class="nota-agente" title="Notas do agente, não são factos">${notas.length === 1 ? 'nota do agente' : `notas do agente (${notas.length})`}</summary>
      <ul>${notas.map(([t, n]) => html`<li class="nota-agente"><b>${t}</b>: ${n}</li>`)}</ul></details>` : ''}
    </div>
  </article>`;
}

/** A secção inteira. Com `arquivo` (só no site local, que tem a cópia dos blogues), leva também o grupo «Referidos nos
 *  blogues», a pesquisa automática pelo nome, à parte e marcado «por confirmar»; a ficha enche #media-arquivo depois.
 *  Vazia se não houver nada. Volta a desenhar-se no sítio ao mostrar os links mortos. */
export function seccaoOuvir(p, { arquivo = false } = {}) {
  const todos = (E.base.media || []).filter((m) => (m.pessoas || []).includes(p.id));
  const gravs = E.gravacoesDe?.[p.id] || []; // os discos desta pessoa, com as funções («voz», «guitarra»…)
  if (!todos.length && !arquivo && !gravs.length) return '';
  const mortos = todos.filter((m) => m.disponivel === false || m.disponivel === 0).length;
  const media = todos.filter(visivel);
  const rtp = [], porDisco = new Map(), outros = [];
  for (const m of media) {
    const it = itemCurado(m);
    if (!tocaAqui(it) && String(it.plataforma).startsWith('rtp')) { rtp.push(m); continue; }
    const discos = new Set([m.gravacao, ...(E.faixasDeMedia?.[m.id] || []).map((x) => x.gravacao.id)].filter((g) => g && E.por.gravacoes[g]));
    if (!discos.size || !tocaAqui(it)) { outros.push(m); continue; }
    for (const g of discos) { if (!porDisco.has(g)) porDisco.set(g, []); porDisco.get(g).push(m); }
  }
  // todos os discos numa só lista, do mais antigo ao mais recente: os com som abrem as faixas, os outros dizem que não há
  const funcoes = (g) => [...new Set(gravs.filter((x) => x.gravacao.id === g).map((x) => x.funcao).filter(Boolean))];
  const ano = (g) => dataMedia({ gravacao: g }) || '9999';
  const discos = [...new Set([...porDisco.keys(), ...gravs.map((x) => x.gravacao.id)])].filter((g) => E.por.gravacoes[g])
    .sort((a, b) => ano(a).localeCompare(ano(b)) || compararPt(E.por.gravacoes[a].titulo, E.por.gravacoes[b].titulo));
  const semSom = discos.filter((g) => !porDisco.has(g)).length;
  const disco = (g) => (porDisco.has(g) ? blocoDisco(E.por.gravacoes[g], porDisco.get(g), funcoes(g)) : discoSemSom(E.por.gravacoes[g], funcoes(g)));
  // os filtros por cima: «Tudo», cada grupo com quantos tem e, no fim, o dos blogues, tracejado (por confirmar)
  const nOutros = agruparMedia(outros).length, nRtp = agruparMedia(rtp).length;
  const grupos = [discos.length && ['discos', 'Discos', discos.length], rtp.length && ['rtp', 'Rádio e televisão', nRtp],
    outros.length && ['outros', discos.length || rtp.length ? 'Outros vídeos e áudios' : 'Vídeos e áudios', nOutros]].filter(Boolean);
  const filtros = grupos.length + (arquivo ? 1 : 0) > 1 ? html`<div class="fichas filtros-ouvir" role="group" aria-label="Mostrar">
    <button type="button" class="ficha" data-filtro-ouvir="" aria-pressed="true">Tudo</button>
    ${grupos.map(([k, nome, n]) => html`<button type="button" class="ficha" data-filtro-ouvir="${k}" aria-pressed="false">${nome}<span class="n">${n}</span></button>`)}
    ${arquivo ? html`<button type="button" class="ficha por-confirmar" data-filtro-ouvir="arquivo" aria-pressed="false"
      title="Pesquisa automática pelo nome nos posts dos blogues: pode incluir homónimos">Referidos nos blogues · por confirmar<span class="n" data-n-arquivo></span></button>` : ''}
  </div>` : '';
  return html`<section class="seccao" id="sec-ouvir" data-separador="ouvir" data-conta="${media.length + semSom}"><h2>Ouvir e ver <small>${media.length
    ? plural(media.length, 'catalogado', 'catalogados') : 'nenhum catalogado'}</small></h2>
    ${media.length || mortos ? html`<p class="aviso-identificacoes">${AVISO_IDENTIFICACOES} ${botaoMortos(mortos, p.id)}</p>` : ''}
    ${filtros}
    ${discos.length ? html`<div class="grupo-ouvir" data-grupo-ouvir="discos" id="ouvir-discos"><h3 class="sub-ouvir">Discos <small class="mudo">${discos.length}, do mais antigo ao mais recente${semSom
      ? `; ${semSom === discos.length ? (semSom === 1 ? 'sem som no arquivo' : 'nenhum com som no arquivo') : `${semSom} sem som no arquivo`}` : ''}</small></h3>
      <div class="discos-ouvir">${discos.slice(0, DISCOS_A_VER).map(disco)}</div>
      ${discos.length > DISCOS_A_VER ? html`<details class="mais-media"><summary>Mostrar os outros ${discos.length - DISCOS_A_VER} discos</summary>
        <div class="discos-ouvir">${discos.slice(DISCOS_A_VER).map(disco)}</div></details>` : ''}</div>` : ''}
    ${rtp.length ? html`<div class="grupo-ouvir" data-grupo-ouvir="rtp"><h3 class="sub-ouvir">Rádio e televisão <small class="mudo">abrem no site da RTP</small></h3>${cartoesMedia(rtp, { limite: 6, aviso: false })}</div>` : ''}
    ${outros.length ? html`<div class="grupo-ouvir" data-grupo-ouvir="outros"><h3 class="sub-ouvir">${grupos.find(([k]) => k === 'outros')[1]}</h3>${cartoesMedia(outros, { limite: 6, aviso: false })}</div>` : ''}
    ${arquivo ? html`<div class="grupo-ouvir por-confirmar" data-grupo-ouvir="arquivo">
      <h3 class="sub-ouvir">Referidos nos blogues <small class="mudo">por confirmar · pesquisa automática pelo nome, pode incluir homónimos; confirmar no post</small></h3>
      <div class="grelha larga" id="media-arquivo"><p class="carregando">A procurar</p></div></div>` : ''}
  </section>`;
}

/** Mostra só um grupo do «Ouvir e ver» (ou todos, com «Tudo»). */
function filtrarOuvir(s, k) {
  for (const b of s.querySelectorAll('[data-filtro-ouvir]')) b.setAttribute('aria-pressed', String(b.dataset.filtroOuvir === k));
  for (const g of s.querySelectorAll('[data-grupo-ouvir]')) g.classList.toggle('filtrado', !!k && g.dataset.grupoOuvir !== k);
}

/** Os vídeos do arquivo que referem a pessoa, alternando os documentos (o 1.º de cada um, depois o 2.º…): uma página de canal
 *  com dezenas de vídeos não enche a secção sozinha. */
export function alternarDocumentos(lista, n) {
  const porDoc = new Map();
  for (const m of lista) { if (!porDoc.has(m.doc_id)) porDoc.set(m.doc_id, []); porDoc.get(m.doc_id).push(m); }
  const filas = [...porDoc.values()], res = [];
  for (let i = 0; res.length < n && filas.some((f) => f.length > i); i++) for (const f of filas) if (f[i] && res.length < n) res.push(f[i]);
  return res;
}

document.addEventListener('click', (e) => {
  const f = e.target.closest('#sec-ouvir [data-filtro-ouvir]');
  if (f) { filtrarOuvir(f.closest('#sec-ouvir'), f.dataset.filtroOuvir); return; }
  // «+ N com link morto» na ficha: redesenha só esta secção; o que a pesquisa no arquivo já trouxe fica, e o filtro escolhido também
  const b = e.target.closest('#sec-ouvir [data-mostrar-mortos]');
  if (!b) return;
  alternarMortos();
  const p = E.por.pessoas[b.dataset.mostrarMortos], s = b.closest('#sec-ouvir');
  if (!p || !s) return;
  const arquivo = s.querySelector('[data-grupo-ouvir="arquivo"]'), nArquivo = s.querySelector('[data-n-arquivo]')?.textContent || '';
  const filtro = s.querySelector('[data-filtro-ouvir][aria-pressed="true"]')?.dataset.filtroOuvir || '';
  const classes = s.className, role = s.getAttribute('role'), rotulo = s.getAttribute('aria-labelledby');
  const t = document.createElement('template');
  t.innerHTML = seccaoOuvir(p, { arquivo: !!arquivo }).toString();
  const nova = t.content.firstElementChild;
  if (!nova) return;
  nova.className = classes;
  if (role) { nova.setAttribute('role', role); nova.setAttribute('aria-labelledby', rotulo); }
  if (arquivo) nova.querySelector('[data-grupo-ouvir="arquivo"]')?.replaceWith(arquivo);
  const n = nova.querySelector('[data-n-arquivo]');
  if (n) n.textContent = nArquivo;
  s.replaceWith(nova);
  filtrarOuvir(nova, nova.querySelector(`[data-filtro-ouvir="${CSS.escape(filtro)}"]`) ? filtro : '');
});
