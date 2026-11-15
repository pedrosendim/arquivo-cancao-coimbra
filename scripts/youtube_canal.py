"""Arquiva os vídeos de um canal ou de uma playlist do YouTube, cada um com o título, a data e a descrição.

As descrições servem para ligar cada vídeo às pessoas e às obras que nomeiam (quem canta, quem toca, autores): decisão do
fundador, 13-11-2026. A frase da descrição fica como citação, verificável no arquivo local. Não sustentam factos das fichas
das pessoas (datas, biografia).

Tudo se lê nas páginas públicas dos vídeos (/watch, permitidas pelo robots.txt), uma de cada vez e com pausa. A lista de
um canal é a dos seus envios («UU…»); a de uma playlist lê-se no painel da página de um vídeo aberto nessa lista, que mostra
uma janela de vídeos de cada vez (percorre-se até ao fim). Sem vídeo de partida, tenta-se o leitor oficial do YouTube
(IFrame API, como em youtube_lista.py, que precisa do servidor local a correr). Não se usam as páginas dos canais (/@nome),
que pedem o consentimento de cookies, nem a pesquisa (/results), vedada pelo robots.txt. Se a página de um vídeo pedir o
consentimento, a recolha pára: não se contorna.

Uso:
  python scripts/youtube_canal.py canal "https://www.youtube.com/watch?v=…"   # todos os vídeos do canal deste vídeo
  python scripts/youtube_canal.py canal UC…                                    # pelo identificador do canal
  python scripts/youtube_canal.py lista "https://www.youtube.com/watch?v=…&list=PL…"
  python scripts/youtube_canal.py video ID [ID …]                # vídeos soltos; diz também o canal de cada um
  opções: --refazer (volta a ler vídeos já arquivados), --porta 8765
Depois: python scripts/indexar.py --paginas
"""
import argparse
import hashlib
import html as html_lib
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

from comum import ARQUIVO
from recolher_blogger import AGENTE
from youtube_lista import ids_da_lista

PASTA = ARQUIVO / "web" / "youtube"
PAUSA = 1.5  # segundos entre pedidos ao YouTube
RE_ID = re.compile(r"[A-Za-z0-9_-]{11}")


def endereco(vid):
    return f"https://www.youtube.com/watch?v={vid}"


def ficheiro(vid):
    return PASTA / (hashlib.sha1(endereco(vid).encode()).hexdigest()[:16] + ".json")


def pagina(url):
    pedido = urllib.request.Request(url, headers={"User-Agent": AGENTE, "Accept-Language": "pt-PT,pt;q=0.9"})
    with urllib.request.urlopen(pedido, timeout=40) as r:
        if "consent." in r.geturl():
            sys.exit("O YouTube pediu o consentimento de cookies. A recolha pára aqui (não se contorna).")
        return r.read().decode("utf-8", "replace")


def painel(vid, lista):
    """O painel da playlist na página do vídeo: (total, [(posição, id)]) da janela de vídeos que a página mostra."""
    t = pagina(f"{endereco(vid)}&list={lista}")
    m = re.search(r"var ytInitialData = (\{.*?\});</script>", t, re.S)
    d = json.loads(m.group(1)) if m else {}
    pl = (((d.get("contents") or {}).get("twoColumnWatchNextResults") or {}).get("playlist") or {}).get("playlist") or {}
    itens = []
    for c in pl.get("contents", []):
        r = c.get("playlistPanelVideoRenderer")
        if not r or not r.get("videoId"):
            continue
        n = (r.get("indexText") or {}).get("simpleText", "")
        n = int(n) if n.isdigit() else (pl.get("currentIndex", -1) + 1 if r["videoId"] == vid else 0)
        if n:
            itens.append((n, r["videoId"]))
    return int(pl.get("totalVideos") or 0), itens


def ids_por_painel(lista, inicio):
    """Todos os vídeos de uma lista, a saltar de janela em janela do painel até ao princípio e ao fim."""
    vistos, feitos, atual, total = {}, set(), inicio, 0
    while atual and atual not in feitos:
        feitos.add(atual)
        total, itens = painel(atual, lista)
        time.sleep(PAUSA)
        vistos.update(itens)
        if not vistos:
            break
        pos = sorted(vistos)
        atual = vistos[pos[-1]] if total and pos[-1] < total else (vistos[pos[0]] if pos[0] > 1 else None)
    print(f"  painel: {len(vistos)} de {total} vídeos da lista")
    return [vistos[p] for p in sorted(vistos)]


def ler_video(vid):
    """Título, canal, data, duração e descrição, lidos na página pública do vídeo. None se não estiver disponível."""
    t = pagina(endereco(vid))
    m = re.search(r"var ytInitialPlayerResponse = (\{.*?\});(?:var |</script>)", t, re.S)
    if not m:
        return None
    d = json.loads(m.group(1))
    v, mf = d.get("videoDetails") or {}, (d.get("microformat") or {}).get("playerMicroformatRenderer") or {}
    if not v.get("title"):
        return None
    return {"id": vid, "titulo": v["title"], "canal": v.get("author", ""), "canal_id": v.get("channelId", ""),
            "canal_url": mf.get("ownerProfileUrl", "").replace("http://", "https://"), "data": (mf.get("publishDate") or "")[:10],
            "duracao": int(v.get("lengthSeconds") or 0), "descricao": v.get("shortDescription") or "",
            "estado": (d.get("playabilityStatus") or {}).get("status", "")}


def arquivar(info, origem):
    """Guarda o vídeo como documento da fonte `youtube`: o texto é o título, o canal, a data e a descrição."""
    cabeca = [info["titulo"], f"Canal: {info['canal']}", f"Publicado: {info['data']}" if info["data"] else ""]
    texto = "\n".join([l for l in cabeca if l] + ["", info["descricao"]]).strip()
    paragrafos = "".join(f"<p>{html_lib.escape(p).replace(chr(10), '<br>')}</p>" for p in info["descricao"].split("\n\n") if p.strip())
    reg = {"url": endereco(info["id"]), "fonte": "youtube", "titulo": info["titulo"], "data": info["data"], "autor": info["canal"],
           "obtido_em": datetime.now(timezone.utc).isoformat(timespec="seconds"), "metodo": "pagina-do-video",
           "texto": texto,
           "html": f"<p>Canal: {html_lib.escape(info['canal'])}" + (f" · {info['data']}" if info["data"] else "") + "</p>" + paragrafos,
           "ficha": {"descricao": info["descricao"], "canal": info["canal"], "canal_id": info["canal_id"], "canal_url": info["canal_url"],
                     "duracao": info["duracao"], "origem": origem, "origens": [origem]}}
    PASTA.mkdir(parents=True, exist_ok=True)
    ficheiro(info["id"]).write_text(json.dumps(reg, ensure_ascii=False, indent=1), encoding="utf-8")


def recolher(ids, origem, refazer=False):
    novos = ja = falhas = 0
    for n, vid in enumerate(ids, 1):
        if not refazer and ficheiro(vid).exists():
            ja += 1
            reg = json.loads(ficheiro(vid).read_text(encoding="utf-8"))  # regista só que também está nesta lista
            origens = reg["ficha"].setdefault("origens", [reg["ficha"].get("origem", "")])
            if origem not in origens:
                origens.append(origem)
                ficheiro(vid).write_text(json.dumps(reg, ensure_ascii=False, indent=1), encoding="utf-8")
            continue
        try:
            info = ler_video(vid)
        except Exception as e:  # um vídeo que falha não pára os outros
            info = None
            print(f"  {n:>4}. {vid}  erro: {e}")
        if info:
            arquivar(info, origem)
            novos += 1
            print(f"  {n:>4}. {info['titulo'][:70]}  [{info['canal']}] descrição: {len(info['descricao'])} car.")
        else:
            falhas += 1
        time.sleep(PAUSA)
    print(f"{novos} vídeos arquivados, {ja} já estavam, {falhas} indisponíveis. Corra python scripts/indexar.py --paginas")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("modo", choices=["canal", "lista", "video"])
    ap.add_argument("alvos", nargs="+")
    ap.add_argument("--refazer", action="store_true")
    ap.add_argument("--porta", type=int, default=8765)
    ap.add_argument("--lista", default="", help="no modo video: a playlist de onde vêm (PL…), quando o painel não os mostra")
    a = ap.parse_args()
    if a.modo == "video":
        ids = [i for x in a.alvos for v in x.split(",")
               for i in RE_ID.findall(urllib.parse.parse_qs(urllib.parse.urlparse(v).query).get("v", [v])[0])[:1]]
        recolher(ids, f"playlist {a.lista}" if a.lista else "vídeo indicado", a.refazer)
        return
    for alvo in a.alvos:
        q = urllib.parse.parse_qs(urllib.parse.urlparse(alvo).query)
        inicio = (q.get("v") or [""])[0] or (alvo if RE_ID.fullmatch(alvo) else "")
        if a.modo == "canal":
            if re.fullmatch(r"UC[A-Za-z0-9_-]{22}", alvo):
                canal, inicio = alvo, ""
            elif inicio:
                info = ler_video(inicio)
                time.sleep(PAUSA)
                if not info or not info["canal_id"]:
                    sys.exit(f"{alvo}: não foi possível ler o canal deste vídeo.")
                canal = info["canal_id"]
                print(f"canal de {inicio}: {info['canal']} ({canal}, {info['canal_url']})")
            else:
                sys.exit(f"{alvo}: indique o link de um vídeo do canal, ou o identificador UC… (as páginas /@nome não se usam).")
            lista, origem = "UU" + canal[2:], f"canal {canal}"
        else:
            lista = (q.get("list") or [alvo])[0]
            origem = f"playlist {lista}"
        if not inicio:  # sem vídeo de partida: o leitor oficial dá o primeiro (e, às vezes, a lista toda)
            pelo_leitor = ids_da_lista(lista, a.porta)
            inicio = pelo_leitor[0] if pelo_leitor else ""
        ids = ids_por_painel(lista, inicio) if inicio else []
        print(f"{origem}: {len(ids)} vídeos")
        recolher(ids, origem, a.refazer)


if __name__ == "__main__":
    main()
