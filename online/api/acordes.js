// Acordes dos vídeos (site/ferramentas/acordes.html). Decisão do fundador (14-11-2026): a análise automática que um
// visitante faz no próprio browser fica logo guardada para todos, marcada «por rever»; só os editores (e administradores)
// a corrigem ou marcam como revista. Guarda-se só a lista de acordes com os tempos, nunca o áudio. A cópia local faz o
// mesmo em scripts/servidor.py (validar_acordes, guardar_acordes).
import { APROVAM, armazem, exigirContribuidor, json, mesmaOrigem } from '../comum.js';

const FORA = 'Pedido recusado: só o próprio site pode fazer isto.';
const INDISPONIVEL = 'Os acordes ainda não estão disponíveis.';
const RE_CHAVE = /^(youtube|vimeo|soundcloud|ficheiro|museu-do-fado):[A-Za-z0-9_.~:/?=&%+#-]{1,300}$/, RE_ACORDE = /^(N|([0-9]|1[01])\|(m7|maj7|dim|aug|sus4|m|7)?(\/([0-9]|1[01]))?)$/;

/** { chave, linha, cobertura } de um pedido, ou { erro }. */
function validar(d) {
  const chave = String(d?.chave || ''), linha = d?.linha;
  if (!RE_CHAVE.test(chave)) return { erro: 'Vídeo desconhecido.' };
  if (!Array.isArray(linha) || !linha.length || linha.length > 3000) return { erro: 'Lista de acordes vazia ou grande demais.' };
  const limpa = [];
  for (const x of linha) {
    if (!Array.isArray(x) || x.length !== 2 || typeof x[0] !== 'number' || !(x[0] >= 0 && x[0] <= 36000) || typeof x[1] !== 'string' || !RE_ACORDE.test(x[1])) {
      return { erro: 'Acorde mal escrito.' };
    }
    limpa.push([Math.round(x[0] * 100) / 100, x[1]]);
  }
  limpa.sort((a, b) => a[0] - b[0]);
  const b = d.batida, batida = b && typeof b.bpm === 'number' && b.bpm >= 30 && b.bpm <= 260 && typeof b.fase === 'number' && b.fase >= 0 && b.fase <= 30
    ? { bpm: Math.round(b.bpm * 10) / 10, fase: Math.round(b.fase * 100) / 100 } : null; // o andamento: { bpm, fase }
  // o contorno do volume (para desenhar a linha de som): ondaPs valores por segundo (4 a 20), de 0 a 99; nunca o som
  const o = d.onda, onda = Array.isArray(o) && o.length && o.length <= 20000 && o.every((v) => Number.isInteger(v) && v >= 0 && v <= 99) ? o : null;
  const ondaPs = Number.isInteger(d.ondaPs) && d.ondaPs >= 1 && d.ondaPs <= 20 ? d.ondaPs : 4;
  return { chave, linha: limpa, cobertura: Math.min(36000, Number(d.cobertura) || limpa[limpa.length - 1][0]), ...(batida ? { batida } : {}),
    ...(onda ? { onda, ondaPs } : {}), ...(d.motor === 'btc' ? { motor: 'btc' } : {}),
    ...(typeof d.nota === 'string' && d.nota.trim() ? { nota: d.nota.trim().slice(0, 300) } : {}) }; // nota: o que se corrigiu
}

export const onRequestGet = async ({ request, env }) => {
  if (!env.ARMAZEM) return json({}, 200);
  const q = new URL(request.url).searchParams;
  if (q.get('lista')) return json(await armazem(env, 'acordesChaves')); // que vídeos já têm acordes (análise em lote)
  const chave = q.get('chave') || '';
  return json(RE_CHAVE.test(chave) ? await armazem(env, 'acordesLer', { chave }) : {});
};

/** A análise automática de quem visita (sem conta). */
export const onRequestPost = async ({ request, env }) => {
  if (!env.ARMAZEM) return json({ erro: INDISPONIVEL }, 503);
  if (!mesmaOrigem(request)) return json({ erro: FORA }, 403);
  const v = validar(await request.json().catch(() => ({})));
  if (v.erro) return json({ erro: v.erro }, 400);
  const r = await armazem(env, 'acordesGuardar', { ...v, ip: request.headers.get('CF-Connecting-IP') });
  return r.erro ? json({ erro: 'Já guardou muitas análises. Tente outra vez daqui a uma hora.' }, 429) : json(r);
};

/** Correção de um editor ou administrador (fica assinada com o id de quem corrigiu). */
export const corrigir = { onRequestPost: async ({ request, env }) => {
  if (!env.ARMAZEM) return json({ erro: INDISPONIVEL }, 503);
  if (!mesmaOrigem(request)) return json({ erro: FORA }, 403);
  const { c, erro } = await exigirContribuidor(request, env);
  if (erro) return erro;
  if (!APROVAM.includes(c.papel)) return json({ erro: 'Só os editores corrigem os acordes.' }, 403);
  const d = await request.json().catch(() => ({}));
  const v = validar(d);
  if (v.erro) return json({ erro: v.erro }, 400);
  return json(await armazem(env, 'acordesGuardar', { ...v, por: c.id, revisto: !!d.revisto }));
} };
