// Peças de leitura comuns às fichas (pessoas, grupos, discos, obras, instrumentos): o selo de revisão com a explicação,
// a linha «Nesta ficha» com os saltos para cada secção, «Partilhar» e «Citar esta ficha», o ano das gravações com as
// marcas de citação e o botão «Ouvir». Os saltos dentro da página não usam #âncoras: o # é a rota do site.
import { E, anoGravacao, dataMedia, nomeContribuidor } from './estado.js';
import { $, $$, html, raw, aviso, fmtData, compararPt } from './util.js';
import { marcas, estadoCitacao, abrirPainel } from './citacoes.js';
import { itemCurado, dadosItem } from './componentes.js';
import { tocaAqui } from './leitor.js';
import { marcaEditorial } from './formularios.js';

// ------------------------------------------------------------------ selo de revisão

/** Quantas citações literais tem a ficha e quantas estão confirmadas no arquivo (o mesmo estado que o painel mostra). */
function citacoesDe(f) {
  let n = 0, ok = 0;
  const ver = (x) => {
    if (Array.isArray(x)) x.forEach(ver);
    else if (x && typeof x === 'object') {
      if ('citacao' in x && 'fonte' in x && String(x.citacao || '').trim()) { n++; if (estadoCitacao(x) === 'verificada') ok++; }
      Object.values(x).forEach(ver);
    }
  };
  ver(f);
  return { n, ok };
}

/** Selo «Rascunho do agente — por rever», «Ficha de contribuidor — por rever» ou «Revisto por …», igual em todos os
 *  tipos de ficha. Tocar no selo explica o que quer dizer, e quantas citações estão confirmadas no arquivo. */
export function seloRevisao(f) {
  const revisto = f.estado_revisao === 'revisto';
  const doEditor = !f.revisto_por || E.contribuidores[f.revisto_por]?.papel === 'dono';
  const rotulo = revisto ? (doEditor ? 'Revisto pelo editor' : `Revisto por ${nomeContribuidor(f.revisto_por)}`)
    : `${f.editorial ? 'Ficha de contribuidor' : 'Rascunho do agente'} — por rever`;
  const { n, ok } = citacoesDe(f);
  const num = (x) => x.toLocaleString('pt-PT');
  // a concordância de cada caso: «a citação … ainda não está», «nenhuma das 2 …», «1 das 3 … está», «2 das 3 … estão»
  const provas = !n ? ''
    : ok === n ? (n === 1 ? 'A citação desta ficha existe, palavra por palavra, no documento arquivado'
      : `As ${num(n)} citações desta ficha existem, palavra por palavra, nos documentos arquivados`)
      : !ok ? (n === 1 ? 'A citação desta ficha ainda não está confirmada no arquivo'
        : `Nenhuma das ${num(n)} citações desta ficha está ainda confirmada no arquivo`)
        : `${num(ok)} das ${num(n)} citações desta ficha ${ok === 1 ? 'está confirmada' : 'estão confirmadas'}, palavra por palavra, nos documentos arquivados; ${n - ok === 1 ? 'a outra ainda não' : 'as outras ainda não'}`;
  const explicacao = revisto
    ? `${nomeContribuidor(f.revisto_por)} marcou esta ficha como revista${f.revisto_em ? ` em ${fmtData(f.revisto_em)}` : ''}.${provas ? ` ${provas}.` : ''}`
    : f.editorial
      ? `Ficha criada por ${nomeContribuidor(f.editorial.por)} e ainda não revista por um editor.${provas ? ` ${provas}.` : ''}`
      : `Rascunho: arrumado pelo agente a partir das fontes e ainda não revisto por uma pessoa.${provas
        ? ` ${provas}${ok === n ? '; falta' : '. Falta'} rever que facto se tirou ${n === 1 ? 'dela' : 'de cada uma'}.` : ''}`;
  return html`<details class="selo-revisao"><summary><span class="selo ${revisto ? 'verde' : 'ouro'}">${rotulo}</span>
    <span class="o-que-e">o que quer dizer?</span></summary><p>${explicacao}</p></details>`;
}

// ------------------------------------------------------------------ «Nesta ficha»: saltos para as secções

/** A barra única da ficha, presa ao topo: à esquerda ouvir, ao meio os saltos para as secções desta ficha e as páginas
 *  ligadas (cronologia, mestres e alunos), à direita partilhar, citar e o histórico. desenharIndice() enche os saltos. */
export const lugarIndice = ({ inicio = '', paginas = '', fim = '', saltos = true } = {}) => html`<nav class="indice-ficha barra-ficha ${saltos ? '' : 'sem-saltos'}"
  ${saltos ? raw('data-indice-ficha') : ''} aria-label="${saltos ? 'Nesta ficha' : 'Ações da ficha'}">
  ${inicio ? html`${inicio}${saltos || paginas ? html`<span class="sep" aria-hidden="true"></span>` : ''}` : ''}${saltos ? html`<div class="indice-saltos" data-saltos></div>` : ''}${paginas}
  ${fim ? html`<div class="barra-fim">${fim}</div>` : ''}</nav>`;

// títulos longos das secções, em versão curta para a linha de saltos
const CURTOS = [['Nas palavras das fontes', 'Nas fontes'], ['Media catalogado', 'Media'], ['Vídeos no arquivo', 'Vídeos no arquivo'],
  ['No arquivo dos blogues', 'Arquivo'], ['Artigos e referências', 'Referências'], ['No blogue do arquivo', 'Blogue']];

/** Enche a linha «Nesta ficha» a partir das secções já desenhadas: o rótulo (data-indice, ou o título da secção) e,
 *  quando se sabe, quantos há (data-n, ou o número com que começa o pequeno texto do título). Volta a correr quando
 *  chegam secções desenhadas depois (a árvore da família, as pesquisas no arquivo). */
export function desenharIndice(vista = document) {
  const nav = $('[data-indice-ficha]', vista);
  if (!nav) return;
  const seccoes = $$(':scope > section', nav.parentElement).filter((s) => !s.hidden && $(':scope > h2', s));
  const entradas = seccoes.map((s, i) => {
    s.id ||= `seccao-${i + 1}`;
    const h2 = $(':scope > h2', s);
    const titulo = [...h2.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent).join('').trim();
    const rotulo = s.dataset.indice || CURTOS.find(([k]) => titulo.startsWith(k))?.[1] || titulo;
    const n = s.dataset.n ?? (/^\s*(\d[\d\s.]*)/.exec($(':scope > small', h2)?.textContent || '')?.[1] || '').replace(/\D/g, '');
    return { id: s.id, rotulo, n: n === '' || n === '0' ? '' : n };
  });
  const saltos = $('[data-saltos]', nav) || nav, poucos = entradas.length < 3;
  saltos.hidden = poucos;
  nav.hidden = poucos && saltos === nav;
  saltos.innerHTML = poucos ? '' : html`<span class="indice-rotulo">Nesta ficha</span>${entradas.map((x) => html`<button type="button" class="indice-salto"
    data-saltar="${x.id}">${x.rotulo}${x.n ? html` <span class="n">${Number(x.n).toLocaleString('pt-PT')}</span>` : ''}</button>`)}`.s;
  // no computador a linha fica presa ao topo: os saltos param por baixo dela, seja qual for a sua altura
  const medir = () => nav.parentElement?.style.setProperty('--indice-h', `${Math.ceil(nav.getBoundingClientRect().height)}px`);
  medir();
  if (!nav.dataset.medida && 'ResizeObserver' in window) { nav.dataset.medida = '1'; new ResizeObserver(medir).observe(nav); }
}

// ------------------------------------------------------------------ separadores da ficha de pessoa e de grupo

/** Os separadores, por esta ordem. Cada secção diz em qual fica (data-separador; sem ele, «Factos e fontes») e quanto
 *  conta para o número do separador (data-conta). Só aparecem os separadores com alguma secção à vista. */
const SEPARADORES = [['resumo', 'Resumo'], ['ouvir', 'Ouvir e ver'], ['membros', 'Membros'], ['discos', 'Discos e obras'],
  ['pessoas', 'Pessoas'], ['factos', 'Factos e fontes'], ['blogues', 'Nos blogues']];
const separadorDe = (s) => s.dataset.separador || 'factos';

/** O lugar dos separadores, logo depois da barra da ficha. desenharSeparadores() enche-o. */
export const lugarSeparadores = (ativo = '') => html`<div class="separadores-ficha" role="tablist" aria-label="Secções da ficha" data-separadores data-ativo="${ativo}" hidden></div>`;

/** Enche os separadores a partir das secções já desenhadas e mostra só as do separador ativo. Volta a correr quando
 *  chegam secções desenhadas depois (a árvore da família, as pesquisas no arquivo). `rotulos`: nomes próprios desta
 *  ficha (ex.: «Discos» quando não há obras). Com um só separador além do Resumo, a ficha fica toda à vista, sem eles. */
export function desenharSeparadores(vista = document, { rotulos = {} } = {}) {
  const nav = $('[data-separadores]', vista);
  if (!nav) return;
  if (Object.keys(rotulos).length) nav.dataset.rotulos = JSON.stringify(rotulos);
  const nomes = { ...Object.fromEntries(SEPARADORES), ...JSON.parse(nav.dataset.rotulos || '{}') };
  const seccoes = $$(':scope > section', nav.parentElement);
  const vistas = seccoes.filter((s) => !s.hidden);
  const lista = SEPARADORES.map(([k]) => k).filter((k) => vistas.some((s) => separadorDe(s) === k));
  const semSeparadores = lista.filter((k) => k !== 'resumo').length < 2;
  nav.hidden = semSeparadores;
  nav.parentElement.classList.toggle('com-separadores', !semSeparadores);
  if (semSeparadores) {
    seccoes.forEach((s) => { s.classList.toggle('fora-do-separador', separadorDe(s) === 'resumo'); s.removeAttribute('role'); });
    return;
  }
  const conta = (k) => vistas.filter((s) => separadorDe(s) === k).reduce((n, s) => n + (Number(s.dataset.conta) || 0), 0);
  // sem escolha no endereço: o Resumo ou, sem ele, o primeiro separador com algo catalogado (não só pesquisas automáticas)
  let ativo = nav.dataset.ativo;
  if (!lista.includes(ativo)) ativo = lista.includes('resumo') ? 'resumo' : lista.find((k) => conta(k)) || lista[0];
  nav.dataset.ativo = ativo;
  nav.innerHTML = html`${lista.map((k) => html`<button type="button" role="tab" id="separador-${k}" data-ir-separador="${k}"
    aria-selected="${String(k === ativo)}" tabindex="${k === ativo ? '0' : '-1'}">${nomes[k]}${conta(k) ? html`<span class="n">${conta(k).toLocaleString('pt-PT')}</span>` : ''}</button>`)}`.s;
  for (const s of seccoes) {
    const k = separadorDe(s);
    s.classList.toggle('fora-do-separador', k !== ativo);
    s.setAttribute('role', 'tabpanel');
    s.setAttribute('aria-labelledby', `separador-${k}`);
  }
  // os saltos dentro da página param por baixo dos separadores, que ficam presos ao topo
  // quando não cabem todos, a borda direita esbate-se até se chegar ao fim (estilo.css: .transborda, .no-fim)
  const medir = () => {
    nav.parentElement?.style.setProperty('--separadores-h', `${Math.ceil(nav.getBoundingClientRect().height)}px`);
    nav.classList.toggle('transborda', nav.scrollWidth > nav.clientWidth + 1);
    nav.classList.toggle('no-fim', nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 2);
  };
  medir();
  if (!nav.dataset.medida) {
    nav.dataset.medida = '1';
    if ('ResizeObserver' in window) new ResizeObserver(medir).observe(nav);
    nav.addEventListener('scroll', medir, { passive: true });
  }
}

/** Muda de separador: guarda-o no endereço (?ver=…, sem tocar nos outros parâmetros) e, se a página já tinha passado
 *  dos separadores, volta ao começo do conteúdo. */
export function ativarSeparador(k, { rolar = true, foco = false } = {}) {
  const nav = $('[data-separadores]');
  if (!nav || nav.hidden) return;
  nav.dataset.ativo = k;
  desenharSeparadores(nav.parentElement);
  const [caminho, qs = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(qs);
  if (k === 'resumo') params.delete('ver'); else params.set('ver', k);
  const resto = params.toString();
  history.replaceState(history.state, '', `#/${caminho}${resto ? '?' + resto : ''}`);
  if (foco) $(`[data-ir-separador="${k}"]`, nav)?.focus();
  if (rolar) {
    // presos ao topo, os separadores não dizem onde começam: mede-se o fim do que vem antes deles
    const antes = nav.previousElementSibling;
    const topo = (antes ? antes.getBoundingClientRect().bottom : nav.getBoundingClientRect().top) + scrollY
      - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cabecalho-h')) || 0);
    if (scrollY > topo) scrollTo({ top: topo, behavior: 'auto' });
  }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-ir-separador]');
  if (b && !b.hasAttribute('data-saltar')) ativarSeparador(b.dataset.irSeparador);
});
// setas, Home e End entre os separadores (como num controlo segmentado)
document.addEventListener('keydown', (e) => {
  const b = e.target.closest?.('[data-separadores] [role="tab"]');
  if (!b || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const todos = $$('[role="tab"]', b.parentElement), i = todos.indexOf(b);
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? todos.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + todos.length) % todos.length;
  e.preventDefault();
  ativarSeparador(todos[j].dataset.irSeparador, { foco: true });
});

/** Leva à secção (ou à linha da tabela de factos) com esse id, abrindo o que a esconda, e põe-lhe o foco. Se estiver
 *  noutro separador da ficha, muda primeiro para ele. */
export function saltar(id) {
  const alvo = document.getElementById(id);
  if (!alvo) return;
  const painel = alvo.closest('.fora-do-separador[role="tabpanel"]');
  if (painel) ativarSeparador(separadorDe(painel), { rolar: false });
  for (let d = alvo.closest('details:not([open])'); d; d = d.parentElement?.closest('details:not([open])')) d.open = true;
  alvo.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  if (!alvo.hasAttribute('tabindex')) alvo.setAttribute('tabindex', '-1');
  alvo.focus({ preventScroll: true });
}

// ------------------------------------------------------------------ partilhar e citar

// o endereço da ficha sem parâmetros: os de fora (?fbclid=…, ?utm_…) vêm antes do #, os da vista depois da rota
const enderecoFicha = () => location.origin + location.pathname + location.hash.split('?')[0];

function hojeCurto() {
  const d = new Date();
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return fmtData(iso, true).replace(/^(\d+) (\S+) /, '$1 $2. '); // «3 nov. 2026»
}

/** Copia; se o browser não deixar, mostra o texto no painel para se copiar à mão. */
function copiar(texto, feito) {
  const mostrar = () => abrirPainel(html`<p class="sobretitulo">Copiar</p><p>O browser não deixou copiar. Selecione o texto e copie-o à mão:</p>
    <textarea class="campo texto-copiar" rows="5" readonly>${texto}</textarea>`);
  if (!navigator.clipboard) { mostrar(); return; }
  navigator.clipboard.writeText(texto).then(() => aviso(feito)).catch(mostrar);
}

/** «Partilhar» e «Citar esta ficha», no topo de cada ficha. `estado`: o estado_revisao da ficha. */
export const botoesPartilha = (titulo, estado) => html`<button type="button" class="botao" data-partilhar="${titulo}">Partilhar</button>
  <button type="button" class="botao" data-citar-ficha="${titulo}" data-revista="${String(estado === 'revisto')}">Citar esta ficha</button>`;

async function partilhar(titulo) {
  const url = enderecoFicha();
  // no telemóvel, a janela de partilha do sistema; no computador, a ligação copiada
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: `${titulo} — Arquivo da Canção de Coimbra`, url }); } catch { /* fechou a janela */ }
    return;
  }
  copiar(url, 'Ligação copiada');
}

function citarFicha(titulo, revista) {
  const texto = `«${titulo}». In Arquivo da Canção de Coimbra (ficha ${revista ? 'revista' : 'em rascunho'}). Consultado a ${hojeCurto()}. Disponível em: ${enderecoFicha()}`;
  abrirPainel(html`<p class="sobretitulo">Citar esta ficha</p><h2>${titulo}</h2>
    <p class="mudo">Para um trabalho ou um artigo. A ficha pode mudar: a data de consulta diz que versão leu.</p>
    <blockquote class="texto-citar">${texto}</blockquote>
    <div class="acoes"><button type="button" class="botao primario peq" data-copiar-referencia-ficha>Copiar</button></div>`);
  $('[data-copiar-referencia-ficha]', $('#painel')).onclick = () => copiar(texto, 'Referência da ficha copiada');
}

document.addEventListener('click', (e) => {
  const s = e.target.closest('[data-saltar]');
  if (s) { e.preventDefault(); saltar(s.dataset.saltar); return; }
  const p = e.target.closest('[data-partilhar]');
  if (p) { partilhar(p.dataset.partilhar); return; }
  const c = e.target.closest('[data-citar-ficha]');
  if (c) citarFicha(c.dataset.citarFicha, c.dataset.revista === 'true');
});

// ------------------------------------------------------------------ imprimir

// um <details> fechado não sai no papel: os factos em «mais N», a lista de família e as ligações das árvores abrem-se
// antes de imprimir (as notas numeradas de app.js contam também as marcas que lá estão) e voltam a fechar-se depois
let abertosParaImprimir = [];
window.addEventListener('beforeprint', () => {
  abertosParaImprimir = $$('details.mais-factos:not([open]), details.relacoes-recolhidas:not([open]), details.ligacoes-arvore:not([open])');
  abertosParaImprimir.forEach((d) => { d.open = true; });
});
window.addEventListener('afterprint', () => {
  abertosParaImprimir.forEach((d) => { d.open = false; });
  abertosParaImprimir = [];
});

// ------------------------------------------------------------------ gravações e media

/** O ano de uma gravação em forma curta, para a coluna de anos das listas: «1957», «1928», «1964/1967≠» quando as
 *  fontes divergem, «—» sem nenhum. O pormenor (gravado, editado, com as marcas) dá-o anoGravacaoHtml. */
export function anoCurto(g) {
  const a = g && anoGravacao(g);
  if (!a) return '—';
  if (!a.factos.length) return a.texto;
  const com = (k) => `${k}${a.testemunho.has(+k) ? ' ✎' : ''}`; // ano que só vem de testemunhos: contribuição assinada
  return a.diverge ? `${[...new Set(a.factos.map((f) => f.data.slice(0, 4)))].sort().map(com).join('/')}≠` : com(a.ano);
}

/** Ano de uma gravação com as marcas de citação dos factos de onde vem: «gravado em 1928 [1]», «1964 [1] ou 1967 [1]
 *  — as fontes divergem»; o de um testemunho leva o ✎ de quem o deu. Só o texto (sem marcas) dentro de ligações e
 *  cartões: anoGravacao(g).texto. */
export function anoGravacaoHtml(g) {
  const a = g && anoGravacao(g);
  if (!a) return '';
  if (!a.factos.length) return a.texto;
  const porAno = new Map();
  for (const f of a.factos) { const k = f.data.slice(0, 4); porAno.set(k, [...(porAno.get(k) || []), f]); }
  // ao lado de cada ano, as marcas das citações e o ✎ de cada testemunho (quem, quando e porquê, no título)
  const sinais = (k) => html`${marcas(porAno.get(k).flatMap((f) => f.fontes || []))}${porAno.get(k).map((f) => marcaEditorial(f.editorial, 'Testemunho dado'))}`;
  const anos = [...porAno.keys()].sort();
  if (anos.length === 1) return html`${a.rotulo}${anos[0]}${sinais(anos[0])}${a.diverge ? ' — as fontes divergem' : ''}`;
  const partes = anos.map((k) => html`${k}${sinais(k)}`);
  if (!a.diverge) return html`${partes.map((x, i) => html`${i ? ' · ' : ''}${x}`)}`;
  return html`${partes.map((x, i) => html`${i ? (i === partes.length - 1 ? ' ou ' : ', ') : ''}${x}`)} — as fontes divergem`;
}

/** «▶ Ouvir (N)» no topo da ficha: põe na fila do leitor, por data (a do media ou o ano do disco), o que toca no próprio
 *  site; os programas da RTP e as partituras abrem no site original e ficam de fora. O mesmo vídeo em dois discos vai uma vez. */
export function botaoOuvirTudo(media) {
  const data = (m) => dataMedia(m) || '9999';
  const vistos = new Set();
  const itens = [...media].sort((a, b) => data(a).localeCompare(data(b)) || compararPt(a.titulo, b.titulo)).map(itemCurado)
    .filter((it) => tocaAqui(it) && it.tipo !== 'partitura' && it.disponivel !== false && it.disponivel !== 0
      && !vistos.has(`${it.plataforma}|${it.chave}`) && vistos.add(`${it.plataforma}|${it.chave}`));
  return itens.length ? html`<button type="button" class="botao primario" data-fila="${raw(dadosItem(itens))}"
    title="Põe na fila do leitor, por data, o que se ouve no próprio site">▶ Ouvir (${itens.length})</button>` : '';
}
