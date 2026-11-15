// Página dos acordes (#/acordes), à maneira das aplicações de cifras: o vídeo do leitor no canto superior esquerdo (o ecrã
// do leitor passa para cá, sem recarregar), à direita o acorde que soa e o seguinte, já com a digitação na guitarra de
// Coimbra ou na viola, por baixo dos quatro comandos de todos os dias (instrumento, afinação, capotraste, tom); o painel tem a
// altura do vídeo. Por baixo de tudo, a linha de som, com os acordes a chegar da direita; o resto em «Mais definições».
// Tudo num ecrã, sem descer a página. Usabilidade pelas orientações da Apple
// (Human Interface Guidelines): controlos segmentados para escolhas exclusivas, botões − / + para números, alvos de 44 px,
// manipulação direta na linha (tocar = ir para esse ponto; arrastar = repetir esse troço, com pegas para o ajustar),
// resposta imediata e atalhos de teclado. Os acordes vêm do arquivo (site/js/acordes.js).
import { $, html, raw, guardar, ler, aviso } from '../util.js';
import { E, visivel, nomeContribuidor } from '../estado.js';
import { podeAprovar } from '../edicao.js';
import { itemCurado } from '../componentes.js';
import { letrasDoItem } from '../letras.js';
import { leitorAtual, chaveAcordes, tocarParaAnalise, acabarAnalisesEmLote, analisarAtual, pararAnalise, analisarEsteVideo } from '../leitor.js';
import { pedirCaptura, guardarAnalise, corrigirAcordes, lerAcordes, simplificar, NOMES_PT, NOMES_EN, TIPOS, nomeAcorde, comoSeMostra, posicoes, tonalidadeDe, nomeTonalidade, tocarPosicao, AFINACOES, velocidadeAnalise, mudarVelocidadeAnalise } from '../acordes.js';
import { diagramaAcorde } from '../diagrama.js';

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const limitar = (x, a, b) => Math.max(a, Math.min(b, x));

const OPCOES = { tom: 0, afinacao: 'coimbra', letras: false, instrumento: 'guitarra', capo: 0, letra: true, vista: 'onda', compasso: 4, simples: true, zoom: 90 };
function lerOpcoes() {
  const g = { ...ler('acordesOpcoes', {}) };
  if (g.afinacao === undefined && g.coimbra === false) g.afinacao = 'padrao'; // as opções de antes
  if (g.vista === 'fita') g.vista = 'onda';
  if (g.zoom === 40) delete g.zoom; // a escala antiga por omissão
  delete g.coimbra; delete g.digitacao;
  return { ...OPCOES, ...g };
}

export async function acordes(el) {
  const { item, relogio: rel } = leitorAtual();
  if (!item || !rel) {
    el.innerHTML = html`<div class="conteudo"><h1>Acordes</h1>
      <p class="lead">Toque um vídeo ou um áudio no leitor (YouTube, Vimeo, SoundCloud ou um áudio do arquivo) e carregue em <b>Acordes</b>, na barra de baixo.</p></div>`.s;
    return;
  }
  const chave = chaveAcordes(item);
  const op = lerOpcoes();
  // a letra do arquivo (com fonte), quando o vídeo está ligado a uma obra que a tem: a versão que se canta aqui, ou a primeira
  const comLetra = letrasDoItem(item)[0] || null;
  const versao = comLetra && (comLetra.versoes.find((v) => v.id === comLetra.ligada) || comLetra.versoes[0]);
  const guardarOp = () => guardar('acordesOpcoes', op);
  const stepper = (rotulo, mais, id, ajuda) => html`<div class="ac-stepper" role="group" aria-label="${rotulo || ajuda[0]}">${rotulo ? html`<span class="ac-stepper-rotulo">${rotulo}</span>` : ''}<button type="button" data-mais="${mais}" data-d="-1" aria-label="${ajuda[0]}">−</button><output id="${id}"></output><button type="button" data-mais="${mais}" data-d="1" aria-label="${ajuda[1]}">+</button></div>`;
  // o que se vê na área de baixo: a linha de som, os compassos, todos os acordes da música (com a digitação) ou a letra
  const VISTAS = [['onda', 'Linha de som'], ['grelha', 'Compassos'], ['todos', 'Todos os acordes'], ...(comLetra ? [['letra', 'Letra']] : [])];
  el.innerHTML = html`<div class="conteudo acordes-pagina">
    <header class="ac-cabeca">
      <h1 class="ac-titulo" title="${item.titulo || ''}"><span class="ac-sobre">Acordes</span>${item.titulo || 'Vídeo'}</h1>
      <div class="ac-chips" id="ac-chips"></div>
    </header>
    <div class="ac-palco">
      <div class="ac-video-caixa"><div class="ac-video" id="ac-video" aria-hidden="true"></div></div>
      <section class="ac-painel" aria-label="O acorde que soa e o seguinte">
        <div class="ac-progresso" id="ac-progresso" hidden><i></i><span></span></div>
        <div class="ac-vazio" id="ac-vazio" hidden><p id="ac-vazio-texto">Este vídeo ainda não tem acordes.</p><button type="button" class="botao primario" id="ac-analisar">Analisar agora</button></div>
        <div class="ac-comandos">
          <div class="ac-campo"><span class="ac-campo-rotulo" id="ac-r-inst">Instrumento</span><div class="segmentado" role="group" aria-labelledby="ac-r-inst"><button type="button" data-op="instrumento" data-v="guitarra">Guitarra</button><button type="button" data-op="instrumento" data-v="viola">Viola</button></div></div>
          <div class="ac-campo"><span class="ac-campo-rotulo" id="ac-r-afin">Afinação</span><div class="segmentado" role="group" aria-labelledby="ac-r-afin"><button type="button" data-op="afinacao" data-v="coimbra" title="Afinação de Coimbra, um tom abaixo: os acordes com os nomes com que se tocam">Coimbra</button><button type="button" data-op="afinacao" data-v="padrao" title="Afinação padrão: os nomes dos acordes como soam">Padrão</button></div></div>
          <div class="ac-campo"><span class="ac-campo-rotulo">Capotraste</span>${stepper('', 'capo', 'ac-capo', ['Capotraste uma casa abaixo', 'Capotraste uma casa acima'])}</div>
          <div class="ac-campo"><span class="ac-campo-rotulo" title="Muda os nomes dos acordes, meio tom de cada vez">Tom dos acordes</span>${stepper('', 'tom', 'ac-tom', ['Acordes meio tom abaixo', 'Acordes meio tom acima'])}</div>
        </div>
        <div class="ac-cartoes">
          <div class="ac-cartao ac-agora">
            <span class="ac-rotulo">Agora</span><b class="ac-nome" id="ac-agora" aria-live="polite">—</b>
            <button type="button" class="ac-dg-botao" id="ac-cartao-agora" title="Ouvir esta posição" aria-label="Ouvir esta posição"><span class="ac-dg" id="ac-dg-agora"></span><span class="ac-ouvir" aria-hidden="true">▶</span></button>
            <div class="ac-posicao" role="group" aria-label="Outras posições deste acorde"><button type="button" id="ac-pos-ant" aria-label="Posição anterior">‹</button><output id="ac-pos"></output><button type="button" id="ac-pos-seg" aria-label="Posição seguinte">›</button></div>
          </div>
          <div class="ac-cartao ac-seguinte">
            <span class="ac-rotulo">A seguir <span class="ac-quando" id="ac-quando"></span></span><b class="ac-nome" id="ac-seguinte">—</b>
            <button type="button" class="ac-dg-botao" id="ac-cartao-seguinte" title="Ouvir esta posição" aria-label="Ouvir o acorde seguinte"><span class="ac-dg" id="ac-dg-seguinte"></span><span class="ac-ouvir" aria-hidden="true">▶</span></button>
          </div>
        </div>
        <p class="ac-edicao-dica" id="ac-edicao-dica" hidden>Toque num acorde da linha para o mudar. Arraste a pega entre dois acordes para mudar quando entra o segundo.</p>
        <section class="ac-inspetor" id="ac-inspetor" aria-label="O acorde escolhido" hidden>
          <div class="ac-insp-cabeca"><b id="ac-insp-nome"></b><span id="ac-insp-tempo"></span><span class="ac-insp-afinacao" id="ac-insp-afinacao"></span><button type="button" id="ac-insp-fechar" aria-label="Fechar" title="Fechar (Esc)">×</button></div>
          <div class="ac-insp-rotulo">Nota</div>
          <div class="ac-notas" id="ac-insp-notas" role="group" aria-label="Nota do acorde"></div>
          <div class="ac-insp-rotulo">Tipo</div>
          <div class="ac-tipos" id="ac-insp-tipos" role="group" aria-label="Tipo do acorde"><button type="button" data-tipo="">Maior</button><button type="button" data-tipo="m">menor</button><button type="button" data-tipo="7">7</button><button type="button" data-tipo="m7">m7</button><button type="button" data-tipo="maj7">7M</button><button type="button" data-tipo="dim">dim</button><button type="button" data-tipo="aug">aum</button><button type="button" data-tipo="sus4">sus4</button></div>
          <label class="ac-insp-baixo"><span class="ac-insp-rotulo">Baixo</span><select id="ac-insp-baixo"></select></label>
          <div class="ac-insp-acoes"><button type="button" id="ac-insp-ouvir" title="Tocar a música a partir deste acorde">▶ Ouvir daqui</button><button type="button" id="ac-insp-n">Sem acorde</button><button type="button" id="ac-insp-juntar" title="Este acorde passa a fazer parte do anterior (Delete)">Juntar ao anterior</button></div>
        </section>
      </section>
    </div>
    <div class="ac-doca" id="ac-doca">
      <div class="ac-barra" id="ac-barra" role="toolbar" aria-label="Linha dos acordes">
        <div class="segmentado" role="group" aria-label="Ver" id="ac-vistas">${VISTAS.map(([v, t]) => html`<button type="button" data-op="vista" data-v="${v}">${t}</button>`)}</div>
        <div class="ac-troco-ctl" id="ac-troco-ctl" hidden><button type="button" id="ac-repetir" aria-pressed="false" title="Repetir este troço">⟲ <span id="ac-ab-texto"></span></button><button type="button" id="ac-limpar" aria-label="Deixar de repetir o troço" title="Deixar de repetir (Esc)">×</button></div>
        <span class="ac-espaco"></span>
        <div class="ac-grupo" id="ac-velocidade" hidden><span class="ac-barra-rotulo" id="ac-r-vel">Velocidade</span><div class="ac-stepper" role="group" aria-labelledby="ac-r-vel"><button type="button" id="ac-vel-menos" aria-label="Mais lento">−</button><button type="button" class="ac-vel-valor" id="ac-vel-valor" title="Voltar à velocidade normal">1×</button><button type="button" id="ac-vel-mais" aria-label="Mais rápido">+</button></div></div>
        <div class="ac-grupo" id="ac-escala"><span class="ac-barra-rotulo">Escala</span><div class="ac-stepper" role="group" aria-label="Escala da linha"><button type="button" id="ac-zoom-menos" aria-label="Ver mais música">−</button><button type="button" id="ac-zoom-mais" aria-label="Ver com mais pormenor">+</button></div></div>
        ${podeAprovar() ? html`<button type="button" class="ac-botao-ajustes" id="ac-editar" title="Corrigir os acordes desta música (fica assinado)">Editar acordes</button>` : ''}
        <button type="button" class="ac-botao-ajustes" id="ac-ajustes-btn" aria-expanded="false" aria-controls="ac-ajustes">Mais definições</button>
      </div>
      <div class="ac-barra ac-barra-edicao" id="ac-barra-edicao" role="toolbar" aria-label="Editar os acordes" hidden>
        <span class="ac-edicao-titulo" title="Parte-se dos acordes como se veem agora. Toque num acorde para o mudar; arraste a fronteira entre dois para mudar quando entra.">A editar os acordes</span>
        <div class="ac-stepper" role="group" aria-label="Desfazer e refazer"><button type="button" id="ac-desfazer" aria-label="Desfazer" title="Desfazer (Ctrl+Z)">↶</button><button type="button" id="ac-refazer" aria-label="Refazer" title="Refazer (Ctrl+Shift+Z)">↷</button></div>
        <button type="button" class="ac-botao-ajustes" id="ac-dividir" title="Começa um acorde novo no ponto da agulha (tecla M)">Novo acorde na agulha</button>
        <span class="ac-espaco"></span>
        <button type="button" class="ac-botao-ajustes" id="ac-cancelar">Cancelar</button>
        <button type="button" class="ac-botao-ajustes ac-primario" id="ac-guardar" aria-expanded="false" aria-controls="ac-guardar-painel">Guardar…</button>
      </div>
      <section class="ac-ajustes" id="ac-ajustes" aria-label="Mais definições" hidden>
        <h2 class="ac-seccao">Como se mostra</h2>
        <div class="ac-lista">
          <div class="ac-opcao"><span>Nomes das notas</span><div class="segmentado" role="group" aria-label="Nomes das notas"><button type="button" data-op="letras" data-v="0">Dó Ré Mi</button><button type="button" data-op="letras" data-v="1">C D E</button></div></div>
          <div class="ac-opcao" id="ac-ajuste-simples"><label class="ac-interruptor" for="ac-simples">Um ou dois acordes por compasso<small>Mostra o acorde que mais soou em cada compasso, sem as notas de passagem</small></label><input type="checkbox" role="switch" id="ac-simples" class="ac-interruptor-caixa"></div>
          <div class="ac-opcao" id="ac-ajuste-compasso"><span>Tempos por compasso</span>${stepper('', 'compasso', 'ac-compasso', ['Menos tempos', 'Mais tempos'])}</div>
        </div>
        <h2 class="ac-seccao">Análise</h2>
        <div class="ac-lista">
          <div class="ac-opcao"><span>Analisar a<small>2× é mais rápido; 1× é mais fiel</small></span><div class="segmentado" role="group" aria-label="Velocidade da análise"><button type="button" data-vel="2">2×</button><button type="button" data-vel="1">1×</button></div></div>
          <div class="ac-opcao" id="ac-linha-reanalisar" hidden><span>Ouvir o vídeo de novo e refazer os acordes</span><button type="button" class="botao peq" id="ac-reanalisar">Analisar outra vez</button></div>
        </div>
        <p class="ac-dica" id="ac-dica">Na linha de som: toque para ir a esse ponto; arraste para repetir um troço (as pontas ajustam-se). Teclas: espaço toca ou pára, ← → 5 s, [ ] marcam o troço, Esc deixa de repetir.</p>
      </section>
      <section class="ac-ajustes ac-guardar-painel" id="ac-guardar-painel" aria-label="Guardar a correção" hidden>
        <h2 class="ac-seccao">Guardar a correção</h2>
        <div class="ac-lista">
          <label class="ac-opcao ac-opcao-texto" for="ac-nota"><span>O que corrigiu<small>Opcional. Fica junto do seu nome e da data.</small></span><textarea id="ac-nota" rows="2" maxlength="300" placeholder="Por exemplo: acordes do refrão"></textarea></label>
          <div class="ac-opcao"><label class="ac-interruptor" for="ac-revisto">Marcar como revistos<small>Os acordes estão certos do princípio ao fim</small></label><input type="checkbox" role="switch" id="ac-revisto" class="ac-interruptor-caixa"></div>
        </div>
        <div class="ac-guardar-botoes"><button type="button" class="botao primario" id="ac-confirmar">Guardar</button></div>
      </section>
      <div class="ac-area">
        <div class="ac-linha" id="ac-linha"><canvas id="ac-onda" tabindex="0" aria-label="Linha dos acordes: toque para ir a um ponto, arraste para repetir um troço"></canvas>
          <div class="ac-sem-onda" id="ac-sem-onda" hidden><span>Esta análise é do método antigo e não tem a linha de som.</span><button type="button" class="botao peq" id="ac-reanalisar2">Analisar outra vez</button></div></div>
        <div class="ac-grelha" id="ac-grelha" hidden></div>
        <div class="ac-faixa" id="ac-faixa" hidden></div>
        ${comLetra ? html`<section class="ac-letra" id="ac-letra" aria-label="Letra" hidden><p class="sobretitulo">Letra · <a href="#/obra/${comLetra.obra.id}">${comLetra.obra.titulo}</a>${versao.rotulo ? ` · ${versao.rotulo}` : ''}</p><div class="letra">${versao.citacao}</div></section>` : ''}
      </div>
    </div>
  </div>`.s;

  // bruta: a análise como está no arquivo; linha: o que se mostra (um ou dois acordes por compasso, nas análises automáticas)
  let linha = [], bruta = [], batidaVista = null, registo = null, posIdx = 0, tonalidade = null;
  const automatica = () => !!registo && registo.origem !== 'humana' && registo.estado !== 'revisto';
  function arrumar() {
    if (edicao) { linha = edicao.linha; batidaVista = edicao.batida; return; }
    if (op.simples && automatica() && bruta.length) ({ linha, batida: batidaVista } = simplificar(bruta, registo.batida || null, { tempos: op.compasso, duracao: rel?.duracao() || 0 }));
    else { linha = bruta; batidaVista = registo?.batida || null; }
  }
  const ab = { a: null, b: null, repetir: false };
  // como se mostram os acordes: afinação de Coimbra (os nomes com que se tocam, um tom acima do que soa) ou padrão
  const vis = () => ({ tom: op.tom, coimbra: op.afinacao === 'coimbra', letras: op.letras });
  const nome = (a) => nomeAcorde(a, vis());
  // as posições: as cordas com os nomes com que se tocam (nas duas afinações), da mais fácil para a mais difícil
  const posicoesDe = (a, n = 4) => { const m = a && a !== 'N' ? comoSeMostra(a, vis()) : null; return m ? posicoes(m, op.instrumento, true, op.capo, n) : []; };
  const duracaoTotal = () => rel.duracao() || (linha.length ? linha[linha.length - 1].t + 10 : 60);
  let tSuave = null, tLido = null, tLidoEm = 0, tQuadro = 0;
  function tempoSuave() {
    const lido = rel.tempo() || 0, agora = performance.now(), vel = rel.velocidade() || 1;
    if (lido !== tLido) { tLido = lido; tLidoEm = agora; }
    if (!rel.aTocar() || tSuave === null) { tSuave = lido; tQuadro = agora; return lido; }
    const previsto = tSuave + ((agora - tQuadro) / 1000) * vel, alvo = tLido + ((agora - tLidoEm) / 1000) * vel;
    tQuadro = agora;
    tSuave = Math.abs(alvo - previsto) > 0.6 ? alvo : previsto + (alvo - previsto) * 0.12;
    return tSuave;
  }
  const emQue = (t) => { let i = -1; for (let k = 0; k < linha.length && linha[k].t <= t; k++) i = k; return i; };

  // ---- cabeçalho: tonalidade, andamento e de onde vêm os acordes
  function desenharChips() {
    const chips = [];
    if (tonalidade) chips.push(html`<span class="ac-chip">${nomeTonalidade(tonalidade, vis())}</span>`);
    if (batidaVista) chips.push(html`<span class="ac-chip">≈ ${Math.round(batidaVista.bpm)} BPM</span>`);
    if (registo) {
      const txt = registo.origem === 'ficheiro' ? 'Só neste computador' : registo.estado === 'revisto' ? `Revistos${registo.por ? ` por ${nomeContribuidor(registo.por)}` : ''}`
        : registo.origem === 'humana' ? `Corrigidos${registo.por ? ` por ${nomeContribuidor(registo.por)}` : ''}, por rever` : `Automáticos, por rever${registo.motor === 'btc' ? '' : ' · método antigo'}`;
      const dica = registo.origem === 'humana' ? `${registo.em ? new Date(registo.em).toLocaleDateString('pt-PT') : ''}${registo.nota ? ` · ${registo.nota}` : ''}` : '';
      chips.push(html`<span class="ac-chip ${registo.estado === 'revisto' ? 'ok' : 'estado'}" title="${dica}">${txt}</span>`);
    }
    $('#ac-chips', el).innerHTML = html`${chips}`.s;
  }

  // ---- os cartões «Agora» e «A seguir», com a digitação
  let acordeAgora = null, acordeSeguinte = null, posAgora = [];
  function desenharCartoes() {
    const a = acordeAgora && acordeAgora !== 'N' ? acordeAgora : null;
    posAgora = posicoesDe(a);
    if (posIdx >= posAgora.length) posIdx = 0;
    const p = posAgora[posIdx] || null, ps = posicoesDe(acordeSeguinte, 1)[0] || null;
    $('#ac-agora', el).textContent = a ? nome(a) : '—';
    $('#ac-seguinte', el).textContent = acordeSeguinte ? nome(acordeSeguinte) : '—';
    $('#ac-dg-agora', el).innerHTML = diagramaAcorde(p, { duplas: op.instrumento === 'guitarra', titulo: a ? `${nome(a)} na ${AFINACOES[op.instrumento].nome.toLowerCase()}` : '' });
    $('#ac-dg-seguinte', el).innerHTML = diagramaAcorde(ps, { duplas: op.instrumento === 'guitarra', titulo: acordeSeguinte ? nome(acordeSeguinte) : '' });
    $('#ac-pos', el).textContent = posAgora.length ? `${posIdx + 1} de ${posAgora.length}` : '';
    $('#ac-pos', el).title = p?.habitual ? 'Digitação habitual' : '';
    $('#ac-pos-ant', el).disabled = $('#ac-pos-seg', el).disabled = posAgora.length < 2;
    $('.ac-posicao', el).style.visibility = posAgora.length ? '' : 'hidden';
    $('#ac-cartao-agora', el).disabled = !p; $('#ac-cartao-seguinte', el).disabled = !ps;
  }
  $('#ac-cartao-agora', el).onclick = () => tocarPosicao(posAgora[posIdx], op.instrumento, op.afinacao);
  $('#ac-cartao-seguinte', el).onclick = () => tocarPosicao(posicoesDe(acordeSeguinte, 1)[0], op.instrumento, op.afinacao);
  $('#ac-pos-ant', el).onclick = () => { if (posAgora.length) { posIdx = (posIdx - 1 + posAgora.length) % posAgora.length; desenharCartoes(); } };
  $('#ac-pos-seg', el).onclick = () => { if (posAgora.length) { posIdx = (posIdx + 1) % posAgora.length; desenharCartoes(); } };

  // ---- os acordes desta música, por ordem de entrada, cada um com a sua digitação (vista «Todos os acordes»)
  let temTodos = false;
  function desenharResumo() {
    const vistos = new Map();
    for (const q of linha) if (q.a !== 'N') { const n = nome(q.a); if (!vistos.has(n)) vistos.set(n, q.a); }
    temTodos = vistos.size > 0;
    $('#ac-faixa', el).innerHTML = [...vistos].map(([n, a]) => html`<button type="button" class="ac-mini" data-acorde="${a}" title="Ouvir"><b>${n}</b>${raw(diagramaAcorde(posicoesDe(a, 1)[0] || null, { titulo: n, duplas: op.instrumento === 'guitarra' }))}</button>`.s).join('');
  }
  $('#ac-faixa', el).onclick = (e) => { const b = e.target.closest('[data-acorde]'); if (b) tocarPosicao(posicoesDe(b.dataset.acorde, 1)[0], op.instrumento, op.afinacao); };

  // ---- a linha de som (canvas): a música passa da direita para a esquerda; a agulha fica a 28% da largura
  const caixa = $('#ac-linha', el), cv = $('#ac-onda', el), g = cv.getContext('2d');
  let W = 0, H = 152, Y_ACORDES = 8, H_ACORDES = 40, Y_ONDA = 92, A_ONDA = 30, dpr = 1, cores = null, inicioLivre = null, livreAte = 0, gesto = null;
  const medir = () => { dpr = devicePixelRatio || 1; W = caixa.clientWidth; H = Math.max(110, caixa.clientHeight || 152);
    H_ACORDES = Math.round(limitar(H * 0.26, 34, 46)); A_ONDA = Math.max(14, Math.floor((H - 18 - Y_ACORDES - H_ACORDES - 16) / 2)); Y_ONDA = Y_ACORDES + H_ACORDES + 8 + A_ONDA; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = `${W}px`; cv.style.height = `${H}px`; cores = null; };
  const vigiaTamanho = new ResizeObserver(medir); vigiaTamanho.observe(caixa);
  const lerCores = () => { const s = getComputedStyle(el), v = (n) => s.getPropertyValue(n).trim(); return { sup: v('--superficie'), sup2: v('--superficie-2'), linha: v('--linha'), forte: v('--linha-forte'), texto: v('--texto'), texto3: v('--texto-3'), ouro: v('--ouro'), ouroForte: v('--ouro-forte'), fundo: v('--fundo'), titulo: v('--f-titulo'), mono: v('--f-mono') }; };
  const AGULHA = () => Math.round(W * 0.28);
  const inicioVista = (t) => (performance.now() < livreAte && inicioLivre != null ? inicioLivre : t - AGULHA() / op.zoom);
  const xDe = (s, ini) => (s - ini) * op.zoom, tDe = (x, ini) => ini + x / op.zoom;
  function desenharLinha(t) {
    if (!W || caixa.hidden) return;
    if (!cores) cores = lerCores();
    const c = cores, ini = inicioVista(t), fimV = tDe(W, ini), dur = duracaoTotal(), base = H - 18;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    // o troço a repetir
    if (ab.a != null && ab.b > ab.a) {
      const xa = xDe(ab.a, ini), xb = xDe(ab.b, ini);
      g.globalAlpha = ab.repetir ? 0.2 : 0.1; g.fillStyle = c.ouro; g.fillRect(xa, 0, xb - xa, base); g.globalAlpha = 1;
      for (const x of [xa, xb]) { g.fillStyle = c.ouro; g.fillRect(x - 1, 0, 2, base); g.beginPath(); g.roundRect(x - 5, Y_ONDA - 14, 10, 28, 5); g.fill(); g.fillStyle = c.sup; g.fillRect(x - 1.5, Y_ONDA - 6, 1, 12); g.fillRect(x + 0.5, Y_ONDA - 6, 1, 12); }
    }
    // os tempos (do andamento estimado), com o início de cada compasso mais forte
    if (batidaVista) {
      const per = 60 / batidaVista.bpm;
      for (let k = Math.max(0, Math.floor((ini - batidaVista.fase) / per)); ; k++) {
        const s = batidaVista.fase + k * per; if (s > fimV || s > dur) break;
        g.globalAlpha = k % op.compasso === 0 ? 0.28 : 0.1; g.fillStyle = c.texto; g.fillRect(Math.round(xDe(s, ini)), Y_ONDA - A_ONDA - 4, 1, 2 * A_ONDA + 8);
      }
      g.globalAlpha = 1;
    }
    // o som: o contorno do volume (ondaPs valores por segundo), uma barra a cada 4 px; o que já soou em dourado, o que vem
    // a cinzento, a nascer na ponta direita; à volta da agulha, as barras do que está a soar crescem um pouco
    const onda = registo?.onda, ps = registo?.ondaPs || 4;
    if (onda?.length) {
      // cada barra é um troço fixo da música (passo segundos): o nível é o máximo do contorno nesse troço, ou, quando o troço
      // é mais curto do que um valor do contorno, o valor interpolado ao meio. Assim as barras não mudam ao andar nem cintilam.
      const PASSO_PX = 4, passo = PASSO_PX / op.zoom, fimOnda = onda.length / ps;
      const nivel = (s0) => {
        const a = s0 * ps, b = (s0 + passo) * ps;
        if (b - a < 1) { const p = (a + b) / 2, i = Math.floor(p), f = p - i; return ((onda[i] || 0) * (1 - f) + (onda[i + 1] || 0) * f) / 99; }
        let m = 0; for (let i = Math.floor(a); i < Math.ceil(b) && i < onda.length; i++) m = Math.max(m, onda[i]); return m / 99;
      };
      const xp = xDe(t, ini);
      for (let n = Math.max(0, Math.floor(ini / passo)); n * passo < Math.min(fimV, fimOnda); n++) {
        const s = n * passo, x = xDe(s, ini);
        const ouvido = s < t, perto = Math.max(0, 1 - Math.abs(x - xp) / 18), nascer = Math.min(1, (W - x) / 60);
        const h = Math.max(1, nivel(s) * A_ONDA * (ouvido ? 1 : nascer) * (1 + 0.25 * perto));
        g.globalAlpha = ouvido ? 0.95 : 0.28 + 0.5 * perto; g.fillStyle = ouvido || perto > 0 ? c.ouro : c.texto;
        g.beginPath(); g.roundRect(x, Y_ONDA - h, PASSO_PX - 1.5, 2 * h, 1.2); g.fill();
      }
      g.globalAlpha = 1;
    } else { g.globalAlpha = 0.4; g.fillStyle = c.texto; g.fillRect(0, Y_ONDA, W, 1); g.globalAlpha = 1; }
    // os acordes
    g.textBaseline = 'middle'; g.font = `600 17px ${c.titulo}`;
    linha.forEach((q, k) => {
      const vazio = q.a === 'N';
      if (vazio && !edicao) return;
      const fim = k + 1 < linha.length ? linha[k + 1].t : dur;
      if (fim < ini || q.t > fimV) return;
      const x = xDe(q.t, ini), w = Math.max(12, xDe(fim, ini) - x - 3), atual = !vazio && q.t <= t && t < fim, escolhido = !!edicao && k === edicao.sel;
      g.beginPath(); g.roundRect(x, Y_ACORDES, w, H_ACORDES, 8);
      if (vazio) { g.setLineDash([4, 4]); g.strokeStyle = escolhido ? c.ouroForte : c.forte; g.lineWidth = escolhido ? 2 : 1; g.stroke(); g.setLineDash([]); }
      else {
        g.fillStyle = atual ? c.ouro : c.sup2; g.fill();
        if (escolhido) { g.strokeStyle = c.ouroForte; g.lineWidth = 2.5; g.stroke(); } else if (!atual) { g.strokeStyle = c.linha; g.lineWidth = 1; g.stroke(); }
      }
      g.save(); g.beginPath(); g.rect(x, Y_ACORDES, w - 4, H_ACORDES); g.clip();
      g.fillStyle = vazio ? c.texto3 : atual ? c.sup : c.texto; g.fillText(vazio ? '—' : nome(q.a), x + 9, Y_ACORDES + H_ACORDES / 2 + 1); g.restore();
      if (edicao && k > 0) { g.fillStyle = c.forte; g.beginPath(); g.roundRect(x - 3.5, Y_ACORDES + H_ACORDES * 0.22, 4, H_ACORDES * 0.56, 2); g.fill(); }
    });
    // as horas, de 5, 10 ou 30 segundos
    const passo = op.zoom >= 60 ? 5 : op.zoom >= 22 ? 10 : 30;
    g.font = `10.5px ${c.mono}`; g.textBaseline = 'alphabetic'; g.fillStyle = c.texto3;
    for (let s = Math.max(0, Math.ceil(ini / passo) * passo); s <= fimV; s += passo) { const x = Math.round(xDe(s, ini)); g.fillRect(x, base, 1, 4); g.fillText(mmss(s), x + 3, H - 3); }
    // a agulha
    const xp = xDe(t, ini);
    g.fillStyle = c.ouroForte; g.fillRect(Math.round(xp) - 1, 0, 2, base);
    g.beginPath(); g.moveTo(xp - 6, 0); g.lineTo(xp + 6, 0); g.lineTo(xp, 7); g.fill();
  }
  // tocar = ir para esse ponto; arrastar = marcar o troço a repetir (e logo repeti-lo); as pontas do troço arrastam-se
  const pontoDe = (e) => e.clientX - cv.getBoundingClientRect().left;
  const naFaixa = (e) => { const y = e.clientY - cv.getBoundingClientRect().top; return y >= Y_ACORDES && y <= Y_ACORDES + H_ACORDES; };
  const fronteiraEm = (x, ini) => { if (!edicao) return -1; for (let k = 1; k < linha.length; k++) if (Math.abs(xDe(linha[k].t, ini) - 1.5 - x) < 7) return k; return -1; };
  const pegaEm = (x, ini) => (ab.a != null && ab.b > ab.a ? (Math.abs(x - xDe(ab.a, ini)) < 14 ? 'a' : Math.abs(x - xDe(ab.b, ini)) < 14 ? 'b' : null) : null);
  cv.onpointerdown = (e) => {
    if (e.button > 0) return;
    cv.setPointerCapture(e.pointerId);
    const x = pontoDe(e), ini = inicioVista(rel.tempo() || 0);
    gesto = { x0: x, ini, t0: limitar(tDe(x, ini), 0, duracaoTotal()), modo: pegaEm(x, ini) || 'toque' };
    if (edicao && naFaixa(e)) { const k = fronteiraEm(x, ini); gesto.modo = k > 0 ? 'fronteira' : 'escolher'; gesto.k = k > 0 ? k : emQue(gesto.t0); }
    inicioLivre = ini; livreAte = Infinity; // a vista fica parada enquanto o dedo estiver na linha
  };
  cv.onpointermove = (e) => {
    const x = pontoDe(e);
    if (!gesto) { const ini = inicioVista(rel.tempo() || 0); cv.style.cursor = pegaEm(x, ini) || (naFaixa(e) && fronteiraEm(x, ini) > 0) ? 'ew-resize' : 'pointer'; return; }
    const t = limitar(tDe(x, gesto.ini), 0, duracaoTotal());
    if (gesto.modo === 'fronteira') {
      if (!gesto.mexeu) { guardarPasso(); gesto.mexeu = true; }
      const L = edicao.linha, k = gesto.k;
      L[k].t = Math.round(limitar(t, L[k - 1].t + 0.1, (k + 1 < L.length ? L[k + 1].t : duracaoTotal()) - 0.1) * 100) / 100;
      edicao.sel = k; edicao.mudou = true; desenharEdicao(); return;
    }
    if (gesto.modo === 'escolher') return;
    if (gesto.modo === 'toque' && Math.abs(x - gesto.x0) > 6) gesto.modo = 'arrastar';
    if (gesto.modo === 'arrastar') { ab.a = Math.min(gesto.t0, t); ab.b = Math.max(gesto.t0, t); }
    else if (gesto.modo === 'a') ab.a = Math.min(t, ab.b - 0.5);
    else if (gesto.modo === 'b') ab.b = Math.max(t, ab.a + 0.5);
    mostrarTroco();
  };
  cv.onpointerup = () => {
    if (!gesto) return;
    const m = gesto.modo;
    livreAte = 0;
    if (m === 'escolher') { escolher(gesto.k); gesto = null; return; }
    if (m === 'fronteira') { gesto = null; editou(); return; }
    if (m === 'toque') rel.irPara(gesto.t0);
    else if (m === 'arrastar') { if (ab.b - ab.a < 0.5) ab.a = ab.b = null; else { ab.repetir = true; rel.irPara(ab.a); rel.tocar(); } }
    else ab.repetir = true;
    gesto = null; mostrarTroco();
  };
  cv.onpointercancel = () => { gesto = null; livreAte = 0; };
  // deslizar na horizontal (trackpad, Shift + roda) mostra outra parte; Ctrl + roda aproxima ou afasta. A roda na vertical
  // continua a descer a página.
  cv.addEventListener('wheel', (e) => {
    if (e.ctrlKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.25 : 0.8); return; }
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!d) return;
    e.preventDefault();
    inicioLivre = inicioVista(rel.tempo() || 0) + d / op.zoom; livreAte = performance.now() + 2500;
  }, { passive: false });
  cv.onkeydown = (e) => {
    const t = rel.tempo() || 0;
    if (e.key === ' ') { e.preventDefault(); if (rel.aTocar()) rel.pausar(); else rel.tocar(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); rel.irPara(limitar(t + (e.key === 'ArrowLeft' ? -5 : 5), 0, duracaoTotal())); }
    else if (e.key === '[') { ab.a = t; if (ab.b != null && ab.b <= t) ab.b = null; mostrarTroco(); }
    else if (e.key === ']') { ab.b = t; if (ab.a == null || ab.a >= t) ab.a = Math.max(0, t - 10); ab.repetir = true; mostrarTroco(); }
    else if (e.key === 'Escape') limparTroco();
  };
  function zoom(f) { op.zoom = limitar(Math.round(op.zoom * f), 8, 120); guardarOp(); }
  $('#ac-zoom-menos', el).onclick = () => zoom(0.75);
  $('#ac-zoom-mais', el).onclick = () => zoom(1.33);
  function mostrarTroco() {
    const tem = ab.a != null && ab.b > ab.a;
    $('#ac-troco-ctl', el).hidden = !tem;
    if (tem) { $('#ac-ab-texto', el).textContent = `${mmss(ab.a)}–${mmss(ab.b)}`; $('#ac-repetir', el).setAttribute('aria-pressed', String(ab.repetir)); }
  }
  function limparTroco() { ab.a = ab.b = null; ab.repetir = false; mostrarTroco(); }
  $('#ac-repetir', el).onclick = () => { ab.repetir = !ab.repetir; if (ab.repetir && ab.a != null) { rel.irPara(ab.a); rel.tocar(); } mostrarTroco(); };
  $('#ac-limpar', el).onclick = limparTroco;

  // ---- a grelha dos compassos: os tempos (do andamento estimado) e, em cada tempo, o acorde quando muda
  let tempos = [], ultimoTempo = -2;
  function desenharGrelha() {
    const gr = $('#ac-grelha', el), b = batidaVista, dur = duracaoTotal();
    if (!b) { gr.innerHTML = ''; tempos = []; return; }
    const per = 60 / b.bpm; tempos = [];
    for (let x = b.fase; x < dur; x += per) tempos.push(x);
    let antes = null, s = '';
    for (let k = 0; k < tempos.length; k += op.compasso) {
      s += '<div class="ac-compasso">';
      for (let j = k; j < Math.min(k + op.compasso, tempos.length); j++) {
        const i = emQue(tempos[j] + per * 0.5), a = i >= 0 ? linha[i].a : 'N', mostra = a !== antes && a !== 'N' ? nome(a) : '';
        antes = a;
        s += `<button type="button" class="ac-tempo" data-j="${j}" data-t="${tempos[j].toFixed(2)}">${mostra ? html`${mostra}`.s : '<span>·</span>'}</button>`;
      }
      s += '</div>';
    }
    gr.innerHTML = s; ultimoTempo = -2;
  }
  $('#ac-grelha', el).onclick = (e) => { const b = e.target.closest('.ac-tempo'); if (b) { rel.irPara(+b.dataset.t); rel.tocar(); } };

  // ---- ajustes
  function desenharOpcoes() {
    for (const b of el.querySelectorAll('[data-op]')) {
      const v = op[b.dataset.op], atual = typeof v === 'boolean' ? (v ? '1' : '0') : String(v);
      b.setAttribute('aria-pressed', String(atual === b.dataset.v));
    }
    for (const b of el.querySelectorAll('[data-vel]')) b.setAttribute('aria-pressed', String(+b.dataset.vel === velocidadeAnalise()));
    $('#ac-capo', el).textContent = op.capo ? `${op.capo}.ª casa` : 'Sem';
    $('#ac-tom', el).textContent = op.tom > 0 ? `+${op.tom}` : op.tom;
    $('#ac-compasso', el).textContent = op.compasso;
    $('#ac-simples', el).checked = op.simples;
    $('#ac-ajuste-simples', el).hidden = !automatica();
    $('#ac-ajuste-compasso', el).hidden = !batidaVista;
    const v = vistaVisivel();
    for (const b of el.querySelectorAll('[data-op="vista"]')) b.setAttribute('aria-pressed', String(b.dataset.v === v));
    el.querySelector('[data-op="vista"][data-v="grelha"]').hidden = !batidaVista;
    el.querySelector('[data-op="vista"][data-v="todos"]').hidden = !temTodos;
    caixa.hidden = v !== 'onda'; $('#ac-escala', el).hidden = v !== 'onda';
    $('#ac-grelha', el).hidden = v !== 'grelha'; $('#ac-faixa', el).hidden = v !== 'todos';
    if (comLetra) $('#ac-letra', el).hidden = v !== 'letra';
    $('#ac-sem-onda', el).hidden = !registo || !!registo.onda?.length || v !== 'onda';
    const re = $('#ac-linha-reanalisar', el);
    if (re) re.hidden = !registo || (!podeAprovar() && !(automatica() && registo.motor !== 'btc'));
  }
  // a vista escolhida, ou a linha de som quando essa não existe neste vídeo (sem andamento, sem acordes, sem letra)
  const vistaVisivel = () => {
    if (edicao) return 'onda';
    return (op.vista === 'grelha' && !batidaVista) || (op.vista === 'todos' && !temTodos) || (op.vista === 'letra' && !comLetra) ? 'onda' : op.vista;
  };
  function tudo() { arrumar(); desenharResumo(); desenharOpcoes(); desenharChips(); desenharGrelha(); ultimo = -2; }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-op], [data-mais], [data-vel]');
    if (!b) return;
    if (b.dataset.vel) { mudarVelocidadeAnalise(+b.dataset.vel); desenharOpcoes(); return; }
    if (b.dataset.op) op[b.dataset.op] = b.dataset.op === 'letras' ? b.dataset.v === '1' : b.dataset.v;
    else { const [min, max] = { capo: [0, 9], tom: [-11, 11], compasso: [2, 4] }[b.dataset.mais]; op[b.dataset.mais] = limitar(op[b.dataset.mais] + +b.dataset.d, min, max); }
    guardarOp(); tudo();
  });
  $('#ac-simples', el).onchange = (e) => { op.simples = e.target.checked; guardarOp(); tudo(); };
  const analisar = () => { $('#ac-vazio', el).hidden = true; analisarEsteVideo(); };
  $('#ac-analisar', el)?.addEventListener('click', analisar);
  $('#ac-reanalisar', el)?.addEventListener('click', analisar);
  $('#ac-reanalisar2', el)?.addEventListener('click', analisar);
  // a velocidade do leitor (ou do ficheiro); o tom do som dos vídeos não se muda aqui (ver a nota no fim de acordes.js)
  // as velocidades que este leitor aceita (o YouTube diz quais; o SoundCloud não muda: aí o controlo não aparece)
  let velMostrada = null;
  const listaVel = () => (rel.velocidades?.() || [1]).slice().sort((a, b) => a - b);
  const mostrarVelocidade = () => {
    const v = rel.velocidade() || 1, lista = listaVel(), chave = `${v}|${lista.join()}`;
    if (chave === velMostrada) return; velMostrada = chave;
    $('#ac-velocidade', el).hidden = lista.length < 2;
    $('#ac-vel-valor', el).textContent = `${v.toLocaleString('pt-PT')}×`;
    $('#ac-vel-menos', el).disabled = v <= lista[0]; $('#ac-vel-mais', el).disabled = v >= lista[lista.length - 1];
  };
  const mudarVel = async (v) => {
    if (!(await rel.mudarVelocidade(v))) aviso('Este vídeo não deixa mudar a velocidade (decisão de quem o publicou).');
    velMostrada = null; mostrarVelocidade();
  };
  const passoVel = (d) => { const lista = listaVel(), v = rel.velocidade() || 1, j = d > 0 ? lista.findIndex((x) => x > v + 1e-6) : lista.findLastIndex((x) => x < v - 1e-6); if (j >= 0) mudarVel(lista[j]); };
  $('#ac-vel-menos', el).onclick = () => passoVel(-1);
  $('#ac-vel-mais', el).onclick = () => passoVel(1);
  $('#ac-vel-valor', el).onclick = () => { if ((rel.velocidade() || 1) !== 1) mudarVel(1); };
  // «Mais definições» abre por cima (popover): fecha com Esc ou ao tocar fora
  const botaoAjustes = $('#ac-ajustes-btn', el), ajustes = $('#ac-ajustes', el);
  const abrirAjustes = (abrir) => { ajustes.hidden = !abrir; botaoAjustes.setAttribute('aria-expanded', String(abrir)); };
  botaoAjustes.onclick = () => abrirAjustes(ajustes.hidden);
  const foraDosAjustes = (e) => {
    if (!ajustes.hidden && !e.target.closest('#ac-ajustes, #ac-ajustes-btn')) abrirAjustes(false);
    if (!$('#ac-guardar-painel', el).hidden && !e.target.closest('#ac-guardar-painel, #ac-guardar')) abrirGuardar(false);
  };
  document.addEventListener('pointerdown', foraDosAjustes);
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !ajustes.hidden) { abrirAjustes(false); botaoAjustes.focus(); } });

  // ---- editar os acordes (editores e administradores). Parte-se do que se vê (com «um ou dois acordes por compasso», é essa
  // versão); a correção fica assinada por quem a fez, com a data e, se quiser, o que corrigiu (/api/acordes/corrigir), e a
  // versão anterior vai para o histórico. Na linha: tocar num acorde escolhe-o e abre o inspetor (nota, tipo, baixo); arrastar
  // a fronteira entre dois muda quando entra o segundo; «Novo acorde na agulha» (M) parte o acorde no ponto que soa;
  // Delete junta-o ao anterior; Ctrl+Z desfaz. Os nomes escolhem-se como se mostram (Coimbra, tom) e guardam-se como soam.
  let edicao = null;
  const desvio = () => op.tom + (op.afinacao === 'coimbra' ? 2 : 0);
  const comoSoa = (r) => (r - desvio() + 120) % 12;
  const mmssd = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`;
  const fotografia = () => ({ linha: edicao.linha.map((q) => ({ ...q })), sel: edicao.sel });
  function guardarPasso() { edicao.hist.push(fotografia()); if (edicao.hist.length > 200) edicao.hist.shift(); edicao.fut = []; }
  function editou() { edicao.mudou = true; tudo(); desenharEdicao(); }
  const fimDe = (k) => (k + 1 < edicao.linha.length ? edicao.linha[k + 1].t : duracaoTotal());
  function comecarEdicao() {
    abrirAjustes(false);
    edicao = { linha: linha.length ? linha.map((q) => ({ t: q.t, a: q.a })) : [{ t: 0, a: 'N' }], batida: batidaVista, hist: [], fut: [], sel: -1, mudou: false };
    $('.acordes-pagina', el).classList.add('a-editar');
    $('#ac-barra', el).hidden = true; $('#ac-barra-edicao', el).hidden = false;
    $('#ac-revisto', el).checked = false; $('#ac-nota', el).value = '';
    tudo(); desenharEdicao(); cv.focus();
  }
  function acabarEdicao() {
    edicao = null; abrirGuardar(false);
    $('.acordes-pagina', el).classList.remove('a-editar');
    $('#ac-barra', el).hidden = false; $('#ac-barra-edicao', el).hidden = true; $('#ac-inspetor', el).hidden = true;
    $('.ac-comandos', el).hidden = $('.ac-cartoes', el).hidden = false; $('#ac-edicao-dica', el).hidden = true;
    tudo();
  }
  function escolher(k) { if (edicao) { edicao.sel = k; desenharEdicao(); } }
  function desenharEdicao() {
    if (!edicao) return;
    $('#ac-desfazer', el).disabled = !edicao.hist.length; $('#ac-refazer', el).disabled = !edicao.fut.length;
    const insp = $('#ac-inspetor', el), q = edicao.linha[edicao.sel];
    insp.hidden = !q; $('.ac-comandos', el).hidden = $('.ac-cartoes', el).hidden = !!q; $('#ac-edicao-dica', el).hidden = !!q;
    if (!q) return;
    $('#ac-insp-afinacao', el).textContent = `${op.afinacao === 'coimbra' ? 'Nomes de Coimbra' : 'Afinação padrão'}${op.tom ? ` · tom ${op.tom > 0 ? '+' : ''}${op.tom}` : ''}`;
    const m = comoSeMostra(q.a, vis()), nomes = op.letras ? NOMES_EN : NOMES_PT;
    $('#ac-insp-nome', el).textContent = q.a === 'N' ? 'Sem acorde' : nome(q.a);
    $('#ac-insp-tempo', el).textContent = `${mmssd(q.t)} – ${mmssd(fimDe(edicao.sel))}`;
    $('#ac-insp-notas', el).innerHTML = nomes.map((n, i) => html`<button type="button" data-nota="${i}" aria-pressed="${String(!!m && m.r === i)}">${n}</button>`.s).join('');
    for (const b of el.querySelectorAll('[data-tipo]')) b.setAttribute('aria-pressed', String(!!m && m.t === b.dataset.tipo));
    const baixo = $('#ac-insp-baixo', el);
    baixo.innerHTML = '<option value="">Sem inversão</option>' + nomes.map((n, i) => html`<option value="${i}">${n}</option>`.s).join('');
    baixo.value = m?.b !== undefined ? String(m.b) : ''; baixo.disabled = !m;
    $('#ac-insp-n', el).setAttribute('aria-pressed', String(q.a === 'N'));
    $('#ac-insp-juntar', el).disabled = edicao.sel === 0;
  }
  function mudarAcorde(muda) {
    const q = edicao?.linha[edicao.sel]; if (!q) return;
    const atual = comoSeMostra(q.a, vis()), novo = { t: '', ...(atual || {}), ...muda };
    if (novo.r === undefined) { aviso('Escolha primeiro a nota.'); return; }
    if (!(novo.t in TIPOS)) novo.t = '';
    guardarPasso();
    const b = novo.b !== undefined && novo.b !== novo.r ? `/${comoSoa(novo.b)}` : '';
    q.a = `${comoSoa(novo.r)}|${novo.t}${b}`;
    editou();
  }
  function dividirNaAgulha() {
    if (!edicao) return;
    const t = Math.round((rel.tempo() || 0) * 100) / 100, L = edicao.linha;
    let k = -1; for (let i = 0; i < L.length && L[i].t <= t; i++) k = i;
    if (k >= 0 && (t - L[k].t < 0.15 || fimDe(k) - t < 0.15)) { escolher(t - L[k].t < 0.15 ? k : k + 1); aviso('Já começa aqui um acorde.'); return; }
    guardarPasso();
    L.splice(k + 1, 0, { t, a: k >= 0 ? L[k].a : 'N' });
    edicao.sel = k + 1; editou();
  }
  function juntarAoAnterior() { const k = edicao?.sel; if (!(k > 0)) return; guardarPasso(); edicao.linha.splice(k, 1); edicao.sel = k - 1; editou(); }
  function desfazer() { if (!edicao?.hist.length) return; edicao.fut.push(fotografia()); Object.assign(edicao, edicao.hist.pop()); editou(); }
  function refazer() { if (!edicao?.fut.length) return; edicao.hist.push(fotografia()); Object.assign(edicao, edicao.fut.pop()); editou(); }
  const guardarPainel = $('#ac-guardar-painel', el), botaoGuardar = $('#ac-guardar', el);
  const abrirGuardar = (abrir) => { guardarPainel.hidden = !abrir; botaoGuardar.setAttribute('aria-expanded', String(abrir)); if (abrir) $('#ac-nota', el).focus(); };
  async function guardarCorrecao() {
    // acordes iguais seguidos juntam-se num só
    const L = [...edicao.linha].sort((a, b) => a.t - b.t).filter((q, i, v) => i === 0 || q.a !== v[i - 1].a);
    const b = $('#ac-confirmar', el); b.disabled = true;
    try {
      const r = await corrigirAcordes(chave, L, { batida: edicao.batida || null, cobertura: duracaoTotal(), revisto: $('#ac-revisto', el).checked, nota: $('#ac-nota', el).value });
      if (r.guardado === false) throw new Error('o servidor não a aceitou');
      edicao.mudou = false; acabarEdicao();
      aviso(r.estado === 'revisto' ? 'Correção guardada e acordes marcados como revistos.' : 'Correção guardada.');
      await carregar();
    } catch (err) { aviso(`A correção não ficou guardada (${err.message}).`); } finally { b.disabled = false; }
  }
  $('#ac-editar', el)?.addEventListener('click', comecarEdicao);
  $('#ac-desfazer', el).onclick = desfazer; $('#ac-refazer', el).onclick = refazer;
  $('#ac-dividir', el).onclick = dividirNaAgulha;
  $('#ac-cancelar', el).onclick = () => { if (!edicao?.mudou || confirm('Deitar fora as alterações aos acordes?')) acabarEdicao(); };
  botaoGuardar.onclick = () => abrirGuardar(guardarPainel.hidden);
  $('#ac-confirmar', el).onclick = guardarCorrecao;
  $('#ac-insp-notas', el).onclick = (e) => { const b = e.target.closest('[data-nota]'); if (b) mudarAcorde({ r: +b.dataset.nota, b: undefined }); };
  $('#ac-insp-tipos', el).onclick = (e) => { const b = e.target.closest('[data-tipo]'); if (b) mudarAcorde({ t: b.dataset.tipo }); };
  $('#ac-insp-baixo', el).onchange = (e) => mudarAcorde({ b: e.target.value === '' ? undefined : +e.target.value });
  $('#ac-insp-n', el).onclick = () => { const q = edicao?.linha[edicao.sel]; if (q && q.a !== 'N') { guardarPasso(); q.a = 'N'; editou(); } };
  $('#ac-insp-juntar', el).onclick = juntarAoAnterior;
  $('#ac-insp-ouvir', el).onclick = () => { const q = edicao?.linha[edicao.sel]; if (q) { rel.irPara(q.t); rel.tocar(); } };
  $('#ac-insp-fechar', el).onclick = () => escolher(-1);
  el.addEventListener('keydown', (e) => {
    if (!edicao || e.target.closest('textarea, input, select')) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) refazer(); else desfazer(); }
    else if (mod && k === 'y') { e.preventDefault(); refazer(); }
    else if (k === 'm' && !mod) { e.preventDefault(); dividirNaAgulha(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && edicao.sel > 0) { e.preventDefault(); juntarAoAnterior(); }
    else if (e.key === 'Escape' && !guardarPainel.hidden) abrirGuardar(false);
    else if (e.key === 'Escape' && edicao.sel >= 0) escolher(-1);
  });
  const avisarSaida = (e) => { if (edicao?.mudou) { e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', avisarSaida);

  // ---- o ecrã do leitor sobre o lugar do vídeo nesta página (sem o recarregar), e o acorde de cada momento
  const leitorEl = $('#leitor'), ecra = $('#leitor-ecra');
  leitorEl.classList.add('em-acordes'); leitorEl.classList.remove('expandido');
  let ultimo = -2;
  // a altura do cabeçalho fixo (telemóvel) e da barra do leitor, lidas quando mudam (não a cada quadro)
  const limites = { topo: 0, leitor: 0 };
  const lerLimites = () => { const st = getComputedStyle(document.documentElement); limites.topo = parseFloat(st.getPropertyValue('--cabecalho-h')) || 0; limites.leitor = parseFloat(st.getPropertyValue('--leitor-h')) || 0; };
  lerLimites(); addEventListener('resize', lerLimites); const vigiaLimites = setInterval(lerLimites, 1000);
  const sair = () => { clearInterval(vigiaLimites); removeEventListener('resize', lerLimites); leitorEl.classList.remove('em-acordes'); ecra.style.cssText = ''; vigiaTamanho.disconnect(); removeEventListener('acordes-progresso', aoProgresso); removeEventListener('acordes-prontos', aoProntos); removeEventListener('acordes-erro', aoErroAnalise); document.removeEventListener('pointerdown', foraDosAjustes); removeEventListener('beforeunload', avisarSaida); };
  function quadro() {
    if (!el.isConnected || leitorAtual().relogio !== rel) { sair(); return; }
    // o vídeo fica por cima de tudo (posição fixa): ao descer a página, corta-se o que passaria por cima do cabeçalho fixo
    // (telemóvel) ou da barra do leitor, em baixo
    const r = $('#ac-video', el).getBoundingClientRect(), cima = Math.max(0, limites.topo - r.top), baixo = Math.max(0, r.bottom - (innerHeight - limites.leitor));
    ecra.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;z-index:31;border-radius:14px${cima || baixo ? `;clip-path:inset(${Math.min(r.height, cima)}px 0 ${Math.min(r.height, baixo)}px 0 round 14px)` : ''}`;
    let t = tempoSuave();
    if (ab.repetir && ab.a != null && ab.b > ab.a && t >= ab.b && !gesto) { rel.irPara(ab.a); t = ab.a; }
    const i = emQue(t);
    if (tempos.length && vistaVisivel() === 'grelha') {
      let j = -1; for (let k = 0; k < tempos.length && tempos[k] <= t; k++) j = k;
      if (j !== ultimoTempo) { el.querySelector('.ac-tempo.atual')?.classList.remove('atual'); const c = el.querySelector(`.ac-tempo[data-j="${j}"]`); c?.classList.add('atual'); if (c && rel.aTocar()) c.scrollIntoView({ block: 'nearest' }); ultimoTempo = j; }
    }
    const k = linha.findIndex((x, n) => n > i && x.a !== 'N'), prox = k >= 0 ? linha[k] : null;
    if (i !== ultimo) {
      ultimo = i;
      const a = i >= 0 ? linha[i].a : null;
      if (a !== acordeAgora) posIdx = 0;
      acordeAgora = a; acordeSeguinte = prox?.a || null;
      desenharCartoes();
    }
    $('#ac-quando', el).textContent = prox ? `· ${Math.max(0, (prox.t - t) / (rel.velocidade() || 1)).toFixed(1)} s` : '';
    desenharLinha(t); mostrarVelocidade();
    requestAnimationFrame(quadro);
  }
  function aoProgresso(e) {
    if (e.detail.chave !== chave) return;
    const p = $('#ac-progresso', el), v = e.detail.progresso;
    p.hidden = false; $('#ac-vazio', el).hidden = true;
    $('i', p).style.width = `${(100 * v).toFixed(1)}%`;
    $('span', p).textContent = v >= 1 ? 'A reconhecer os acordes…' : `A ouvir a música… ${Math.round(100 * v)}%`;
  }
  function aoErroAnalise(e) {
    if (e.detail.chave !== chave) return;
    $('#ac-progresso', el).hidden = true;
    $('#ac-vazio-texto', el).textContent = e.detail.mensagem; $('#ac-vazio', el).hidden = false;
  }
  async function aoProntos(e) { if (e.detail.chave === chave) { $('#ac-progresso', el).hidden = true; await carregar(); } }
  addEventListener('acordes-progresso', aoProgresso);
  addEventListener('acordes-prontos', aoProntos);
  addEventListener('acordes-erro', aoErroAnalise);

  async function carregar() {
    registo = await lerAcordes(chave);
    bruta = registo ? registo.linha.map(([t, a]) => ({ t, a })) : [];
    tonalidade = tonalidadeDe(bruta);
    $('#ac-vazio', el).hidden = !!registo || !!leitorAtual().analise;
    tudo();
  }
  medir();
  desenharOpcoes(); desenharCartoes(); mostrarTroco();
  if (leitorAtual().analise?.chave === chave) aoProgresso({ detail: { chave, progresso: leitorAtual().analise.progresso } });
  await carregar();
  requestAnimationFrame(quadro);
}

// ---- «Analisar os acordes do arquivo» (#/acordes/analisar, para quem tem acesso): todos os vídeos e áudios que o leitor
// sabe comandar e que ainda não têm acordes, um de cada vez, a 2× e sem som, com uma só licença para ouvir o separador.
// Pode abrir-se em vários separadores ao mesmo tempo: cada um ouve o seu, e combinam entre si (BroadcastChannel) para não
// analisarem o mesmo vídeo. A análise continua se se mudar de página; esta página mostra o estado quando se volta.
const ANALISAVEIS = new Set(['youtube', 'vimeo', 'soundcloud', 'facebook', 'ficheiro', 'museu-do-fado']);
const LONGO = 20 * 60;
let lote = null; // { itens, feitas, falhas, ocupadas, registo, atual, progresso, ativo, captura, longos }

const esperarQue = (cond, ms) => new Promise((ok) => { const t0 = Date.now(), v = setInterval(() => { if (cond()) { clearInterval(v); ok(true); } else if (Date.now() - t0 > ms) { clearInterval(v); ok(false); } }, 300); });
/** Rejeita se o tempo do leitor não andar durante 45 s (vídeo encravado, publicidade, rede). */
const comVigia = (promessa, tempo) => new Promise((ok, falha) => {
  let ultimo = -1, desde = Date.now();
  const v = setInterval(() => { const x = tempo(); if (x !== ultimo) { ultimo = x; desde = Date.now(); } else if (Date.now() - desde > 45000) { clearInterval(v); falha(new Error('parou a meio')); } }, 3000);
  promessa.then((r) => { clearInterval(v); ok(r); }, (e) => { clearInterval(v); falha(e); });
});

export async function analisarTodos(el) {
  if (!lote) {
    const vistos = new Set(), itens = [];
    for (const m of E.base.media) {
      if (!visivel(m) || m.disponivel === false) continue;
      const it = itemCurado(m);
      if (!ANALISAVEIS.has(it.plataforma)) continue;
      const k = chaveAcordes(it);
      if (vistos.has(k)) continue;
      vistos.add(k); itens.push({ ...it, k });
    }
    lote = { itens, feitas: new Set(), falhas: new Map(), ocupadas: new Set(), registo: [], atual: null, progresso: 0, ativo: false, captura: null, longos: false };
    try { (await (await fetch('/api/acordes?lista=1')).json()).chaves?.forEach((k) => lote.feitas.add(k)); } catch { /* sem servidor */ }
    if ('BroadcastChannel' in window) {
      lote.canal = new BroadcastChannel('acordes-lote');
      lote.canal.onmessage = (e) => { if (e.data?.ocupada) lote.ocupadas.add(e.data.ocupada); if (e.data?.feita) { lote.feitas.add(e.data.feita); lote.ocupadas.delete(e.data.feita); } desenharLote(); };
    }
  }
  el.innerHTML = html`<div class="conteudo lote-acordes">
    <h1>Analisar os acordes do arquivo</h1>
    <p class="lead">Cada vídeo analisa-se uma vez e os acordes ficam para todos. Este separador ouve um vídeo de cada vez, a 2× e sem som; abra esta página noutros separadores para ir mais depressa (cada um pede licença uma vez).</p>
    <div class="lote-numeros" id="lote-numeros"></div>
    <div class="lote-barra"><i id="lote-barra"></i></div>
    <p class="lote-atual" id="lote-atual"></p>
    <div class="lote-botoes">
      <button type="button" class="botao primario" id="lote-comecar">Começar</button>
      <button type="button" class="botao" id="lote-parar">Parar</button>
      <label><input type="checkbox" id="lote-longos"> incluir os que têm mais de 20 minutos</label>
    </div>
    <ol class="lote-registo" id="lote-registo"></ol>
  </div>`.s;
  $('#lote-longos', el).checked = lote.longos;
  $('#lote-longos', el).onchange = (e) => { lote.longos = e.target.checked; };
  $('#lote-comecar', el).onclick = comecarLote;
  $('#lote-parar', el).onclick = () => { lote.ativo = false; pararAnalise(); desenharLote(); };
  desenharLote();
}

function desenharLote() {
  if (!lote || !document.getElementById('lote-numeros')) return;
  const total = lote.itens.length, feitas = lote.itens.filter((i) => lote.feitas.has(i.k)).length, falhas = lote.falhas.size;
  const falta = total - feitas - falhas;
  $('#lote-numeros').innerHTML = html`<span><b>${total}</b> vídeos e áudios</span><span><b>${feitas}</b> com acordes</span><span><b>${falta}</b> por analisar</span>${falhas ? html`<span><b>${falhas}</b> saltados</span>` : ''}`.s;
  $('#lote-barra').style.width = `${total ? (100 * (feitas + falhas + (lote.ativo ? lote.progresso : 0)) / total).toFixed(2) : 0}%`;
  $('#lote-atual').textContent = lote.ativo ? (lote.atual ? `A analisar: ${lote.atual.titulo || lote.atual.k} — ${Math.round(100 * lote.progresso)}%` : 'A preparar o seguinte…')
    : falta ? (feitas ? 'Parado.' : '') : 'Todos os vídeos e áudios têm acordes.';
  $('#lote-comecar').disabled = lote.ativo || !falta; $('#lote-parar').disabled = !lote.ativo;
  $('#lote-registo').innerHTML = lote.registo.slice(-40).reverse().map((x) => html`<li class="${x.ok ? 'ok' : 'falha'}">${x.ok ? '✓' : '—'} ${x.titulo} <small>${x.nota}</small></li>`.s).join('');
}

async function comecarLote() {
  if (lote.ativo) return;
  try { lote.captura = await pedirCaptura(); } catch (e) { aviso(e.message); return; }
  lote.ativo = true; desenharLote();
  const nota = (it, ok, texto) => { lote.registo.push({ ok, titulo: it.titulo || it.k, nota: texto }); if (!ok) lote.falhas.set(it.k, texto); desenharLote(); };
  while (lote.ativo) {
    const it = lote.itens.find((i) => !lote.feitas.has(i.k) && !lote.ocupadas.has(i.k) && !lote.falhas.has(i.k));
    if (!it) break;
    lote.atual = it; lote.progresso = 0; lote.canal?.postMessage({ ocupada: it.k }); desenharLote();
    tocarParaAnalise(it);
    const pronto = await esperarQue(() => { const L = leitorAtual(); return L.item && chaveAcordes(L.item) === it.k && L.relogio && L.relogio.duracao() > 0; }, 20000);
    if (!lote.ativo) break;
    if (!pronto) { nota(it, false, 'não toca aqui (removido ou sem incorporação)'); continue; }
    const dur = leitorAtual().relogio.duracao();
    if (!lote.longos && dur > LONGO) { nota(it, false, `${Math.round(dur / 60)} min: fica para depois`); continue; }
    try {
      const r = await comVigia(analisarAtual(lote.captura, (p) => { lote.progresso = p; desenharLote(); }), () => leitorAtual().relogio?.tempo());
      if (r.linha.some((x) => x.a !== 'N')) { await guardarAnalise(r.chave, r.linha, r.batida, 0, r.extra || {}); nota(it, true, `${r.linha.filter((x) => x.a !== 'N').length} acordes`); }
      else nota(it, false, 'nenhum acorde reconhecido');
      lote.feitas.add(it.k); lote.canal?.postMessage({ feita: it.k });
    } catch (e) { pararAnalise(); nota(it, false, e.message); if (/licença|partilha/i.test(e.message)) lote.ativo = false; }
  }
  lote.ativo = false; lote.atual = null;
  lote.captura?.fechar(); lote.captura = null;
  acabarAnalisesEmLote();
  desenharLote();
}
