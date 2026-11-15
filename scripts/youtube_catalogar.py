"""Cataloga os vídeos do YouTube arquivados por youtube_canal.py pelo que a descrição de cada um diz: quem canta e quem toca
(ligados ao vídeo) e de quem são a música e a letra (ligados à obra).

Decisão do fundador (13-11-2026): nos canais e playlists que ele indicou, e nos vídeos do YouTube já catalogados, a descrição
de cada vídeo serve para o ligar a quem canta, a quem toca e aos autores. Não escreve informação nova: cada ligação cita o
troço do título ou da descrição onde está o nome, e esse troço confere-se no arquivo local (validar.py).

Vídeos novos (dados/media/yt-<…>.json). É da Canção de Coimbra quando
  - o título ou a descrição o dizem, com as regras do rtp_catalogar.py (canção, fado, guitarra ou balada de Coimbra…);
  - o vídeo está numa playlist que o fundador indicou como de fados a incluir (LISTAS_DO_FUNDADOR);
  - é de um acontecimento da Canção de Coimbra (Serenata Monumental, Mês do Fado, Queima das Fitas, Latada) e Coimbra
    aparece no vídeo ou no nome do canal;
  - o título nomeia um músico do arquivo, ou um grupo de fado do arquivo (não estudantinas, tunas, orfeões ou coros), fora
    de quem tem muito repertório que não é de Coimbra (José Afonso, Adriano Correia de Oliveira: avisos do fundador);
  - nomeia uma obra do arquivo (ligada pelas regras de baixo).
  Só o nome do canal não chega. Os outros não se catalogam e saem no relatório, para quem edita decidir.

Créditos. A descrição costuma ter linhas como «Música: …», «Letra: …», «Voz: …», «Guitarra: …». Quem só aparece como autor
(música, letra, poema, composição) não se liga ao vídeo: fica como autor da obra. Quem canta, toca, ou é nomeado sem rótulo,
liga-se ao vídeo.

Pessoas e obras. Uma pessoa liga-se só quando o nome (completo, ou alternativo com o mesmo apelido) é de uma, e uma só, ficha
do arquivo. Uma obra, só quando o título (com duas palavras ou mais) é de uma única obra e um dos seus autores também é
nomeado no vídeo (há outras «Variações em Lá Menor» além das de Artur Paredes). Quando dois nomes se sobrepõem, fica o mais
longo («Conjunto de António Portugal», não «António Portugal»). Uma obra que ainda não está no arquivo, com créditos na
descrição, fica como proposta (arquivo/relatorios/youtube-obras-propostas.json), para criar depois de revista.

Fichas que já existem (--enriquecer). Por pedido do fundador, acrescentam-se as pessoas, as obras e as citações que a descrição
dá, sem mudar mais nada da ficha. Uma ficha com contribuições humanas assinadas, ou já revista por um editor, não se toca: sai
no relatório. Nunca se volta a criar o que um editor retirou do catálogo (dados/excluidos.json).

Uso:
    python scripts/youtube_catalogar.py --simular          # o que faria, vídeo a vídeo, e o que fica de fora
    python scripts/youtube_catalogar.py [--so ID,ID…]       # cria as fichas dos vídeos novos
    python scripts/youtube_catalogar.py --enriquecer [--simular]   # completa as fichas que já existem
Antes: youtube_canal.py e indexar.py --paginas. Depois: validar.py e construir.py
"""
import argparse
import json
import re
from collections import Counter, defaultdict

from comum import ARQUIVO, DADOS, RE_YOUTUBE, carregar_excluidos, chave_endereco, escrever_json, ler_json, slug
from rtp_catalogar import CONTEXTO, CONTEXTO_EM_COIMBRA, SO_INSTRUMENTO, _EM_COIMBRA, indice_pessoas

PASTA = ARQUIVO / "web" / "youtube"
PROPOSTAS = ARQUIVO / "relatorios" / "youtube-obras-propostas.json"
MAX_CITACAO = 300
# playlists que o fundador indicou como fados a incluir (13-11-2026): tudo o que lá está conta
LISTAS_DO_FUNDADOR = {"playlist PLr-Eww98CI1-6IQIMv4ETSbrQADZ9z_-h", "playlist PLzQpF44GWWaubfXA5HGrCAmZPn80Ce-J9"}
EVENTOS = re.compile(r"serenata monumental|m[eê]s do fado|queima das fitas|latada|serenata da queima", re.I)
# o nome no título não basta para estes: muito repertório fora da Canção de Coimbra (avisos do fundador)
MISTOS = {"jose-afonso", "adriano-correia-de-oliveira", "duarte-silva", "avelino-baptista"}
NAO_GRUPO_DE_FADO = re.compile(r"estudantina|tuna|orfeon|orfeao|coro|tricana")
# troços de uma linha: «Música: X | Letra: Y», «Voz: X - Guitarra: Y»
CORTES = re.compile(r"\s*[|•·]\s*|\s+[–—-]\s+|;\s+|\s{3,}|(?<=[.!?])\s+(?=[\"«“]?[A-ZÀ-Ý])")
# créditos técnicos e de quem publica: ninguém aqui se liga ao vídeo («Publicado por Octávio Sérgio em Guitarra de Coimbra»)
TECNICO = re.compile(r"^[\"«“]?\s*(?:publicad|partilhad|v[ií]deo\s|tratad|gravad|grava[çc]|filmad|filmagem|imagem|imagens|fotograf|"
                     r"montagem|edi[çc]|editad|realiza|produ[çc]|capta|som\b|digitaliza|restaur|carregad|fonte\b|retirad|cedid|"
                     r"agradec|obrigad|direitos|copyright|©)", re.I)
# no máximo tantas pessoas por vídeo pelo texto solto: mais do que isto costuma ser a ficha técnica do disco inteiro
MAX_SOLTAS = 8
PALAVRAS_DE_GRUPO = re.compile(r"grupo|conjunto|quarteto|quinteto|trio|tuna|orfe|sec[cç]|coro|ensemble|orquestra|fado|estudantina")
ROTULO = re.compile(r"^\s*([A-Za-zÀ-ÿ.ºª ]{3,40}?)\s*:\s*(.+)$")
PAPEIS_ROTULO = [  # (expressão no rótulo, papel)
    (r"m[uú]sica|composi[cç]|compositor|melodia", "musica"),
    (r"letra|poema|poesia|versos", "letra"),
    (r"^autor", "autor"),
    (r"voz|vozes|canto|cantor|guitarr|viola|baixo|int[eé]rpret|interpreta|arranjo|acompanha|percuss|piano|violino|flauta", "interprete"),
]


def indice_obras():
    """título (slug, sem o que está entre parênteses) → ids das obras com esse título ou título alternativo."""
    por = defaultdict(set)
    for f in (DADOS / "obras").glob("*.json"):
        o = ler_json(f)
        for t in [o.get("titulo", "")] + [x if isinstance(x, str) else x.get("titulo", "") for x in o.get("titulos_alternativos", [])]:
            s = slug(re.sub(r"\s*[\[(].*?[\])]", "", t))
            if len(s.split("-")) >= 2:
                por[s].add(o["id"])
    return por


def segmentos(titulo, descricao):
    """[(troço tal como está, papéis)] do título e de cada linha da descrição; papéis vêm do rótulo («Música e letra:»)."""
    saida = [(titulo.strip(), {"titulo"})]
    for linha in descricao.split("\n"):
        herdado = set()  # «Letra: 1ª quadra popular; 2ª e 3ª quadras de José Afonso»: a segunda parte continua a ser letra
        for parte in CORTES.split(linha):
            parte = parte.strip()
            if not parte:
                continue
            papeis = set()
            m = ROTULO.match(parte)
            if TECNICO.match(parte):
                papeis = {"tecnico"}
            elif m:
                rot = m.group(1).lower()
                papeis = {p for exp, p in PAPEIS_ROTULO if re.search(exp, rot)} or ({"tecnico"} if TECNICO.match(rot) else set())
            elif herdado & {"musica", "letra", "autor"}:
                papeis = set(herdado)
            herdado = papeis
            saida.append((parte, papeis))
    return saida


PALAVRA = re.compile(r"[^\W_]+(?:['’][^\W_]+)?")
PARTICULAS = {"de", "da", "do", "dos", "das", "d"}


def por_primeira(chaves_ok):
    """chaves agrupadas pela primeira palavra (para procurar depressa)."""
    idx = defaultdict(list)
    for c in chaves_ok:
        idx[c.split("-")[0]].append(c.split("-"))
    return idx


def achados(segs, idx, nomes=False):
    """[(chave, troço, papéis)] das chaves que aparecem em palavras inteiras; das que se sobrepõem, fica a mais longa.
    Com nomes=True, um nome que continua no texto não conta: «José Manuel» e «Manuel dos Santos» não são «José Manuel dos
    Santos» (outra palavra com maiúscula colada antes ou depois, ou «de/da/dos …» seguido de maiúscula)."""
    saida = []
    for texto, papeis in segs:
        toks = [(m.start(), m.end(), m.group(0)) for m in PALAVRA.finditer(texto)]
        partes, dono = [], []
        for j, (_, _, t) in enumerate(toks):
            for p in slug(t).split("-"):
                if p:
                    partes.append(p)
                    dono.append(j)
        maiusculas = sum(ch.isupper() for ch in texto) > 0.8 * max(1, sum(ch.isalpha() for ch in texto))
        cands = []
        for i, p in enumerate(partes):
            for kw in idx.get(p, ()):
                if partes[i:i + len(kw)] == kw:
                    cands.append((i, i + len(kw), "-".join(kw)))
        colado = lambda a, b: not texto[toks[a][1]:toks[b][0]].strip()  # só espaços entre as duas palavras
        sobe = lambda j: toks[j][2][:1].isupper()
        for a, b, c in cands:
            if any((a2 <= a and b <= b2) and (b2 - a2) > (b - a) for a2, b2, _ in cands):
                continue
            if nomes and not maiusculas:
                t0, t1 = dono[a], dono[b - 1]
                antes = t0 > 0 and colado(t0 - 1, t0) and (sobe(t0 - 1) or (toks[t0 - 1][2].lower() in PARTICULAS and t0 > 1
                                                                          and colado(t0 - 2, t0 - 1) and sobe(t0 - 2)))
                depois = t1 + 1 < len(toks) and colado(t1, t1 + 1) and (sobe(t1 + 1) or (toks[t1 + 1][2].lower() in PARTICULAS
                                                                                     and t1 + 2 < len(toks) and colado(t1 + 1, t1 + 2) and sobe(t1 + 2)))
                if antes or depois:
                    continue
            saida.append((c, texto, papeis))
    return saida


def titulo_da_obra(titulo, nomes):
    """O título provável da peça, a partir do título do vídeo: o que está entre aspas, ou o primeiro troço que não é um nome."""
    q = re.search(r"[«\"“]([^»\"”]{3,80})[»\"”]", titulo)
    if q:
        return q.group(1).strip()
    for parte in CORTES.split(titulo):
        p = parte.strip()
        if p and not any(f"-{c}-" in f"-{slug(p)}-" for c in nomes) and not re.search(r"serenata|gala|concerto|m[eê]s do fado|#", p, re.I):
            return p
    return ""


class Catalogo:
    def __init__(self):
        por_chave, todos, musicos, individuos = indice_pessoas()
        self.grupos = {i for ids in por_chave.values() for i in ids if i not in individuos}
        self.conta_no_titulo = {i for ids in por_chave.values() for i in ids if i not in MISTOS and (
            (i in individuos and i in musicos) or (i not in individuos and not NAO_GRUPO_DE_FADO.search(i)))}
        # todos os nomes da ficha contam, também os alternativos de duas palavras com outro apelido («Pedro Sendim», de
        # Pedro Sendim Miranda), desde que sejam de uma só ficha: na RTP isso dava homónimos («António Sérgio»), mas aqui são
        # os nomes que o fundador indicou para cada pessoa, e o nome que continua no texto já não conta (achados)
        self.pessoas_ok = {c: next(iter(ids)) for c, ids in todos.items() if len(ids) == 1}
        self.partilhados = {c: tuple(sorted(ids)) for c, ids in todos.items() if len(ids) > 1}
        # mas esses nomes curtos («Maria José», «Luís Filipe») só contam num crédito de quem canta ou toca («Voz: …») ou
        # quando são, sozinhos, um troço do título («Augusto Camacho - Quando os Sinos Dobram»): «Tema para Maria José» não
        self.so_em_creditos = {c for c in self.pessoas_ok if c not in por_chave}
        # e, num crédito, só quando o vídeo é também de um grupo de que a pessoa é membro: «Voz: Luís Afonso» num vídeo do
        # d'Anto é Luís Afonso Baptista (nascido em 1997, indicação do fundador); noutro vídeo, mais antigo, é outra pessoa
        self.grupos_de = defaultdict(set)
        for f in (DADOS / "pessoas").glob("*.json"):
            p = ler_json(f)
            for rel in p.get("relacoes") or []:
                if isinstance(rel, dict) and rel.get("tipo") == "membro_de" and rel.get("alvo"):
                    self.grupos_de[p["id"]].add(rel["alvo"])
        por_obra = indice_obras()
        self.obras_ok = {c: next(iter(ids)) for c, ids in por_obra.items() if len(ids) == 1}
        self.obras_partilhadas = {c: tuple(sorted(ids)) for c, ids in por_obra.items() if len(ids) > 1}
        self.idx_pessoas = por_primeira(set(self.pessoas_ok) | set(self.partilhados))
        self.idx_obras = por_primeira(set(self.obras_ok) | set(self.obras_partilhadas))
        self.autores = {}
        for f in (DADOS / "obras").glob("*.json"):
            o = ler_json(f)
            self.autores[o["id"]] = set(o.get("musica") or []) | set(o.get("letra") or [])

    def analisar(self, f, r, obras_da_ficha=(), pessoas_da_ficha=()):
        """O que a descrição dá: pessoas do vídeo, obras, autores, citações, nomes por ligar e se é da Canção de Coimbra.
        Um nome no título («Minha Mãe - José Afonso») é muitas vezes o do autor: não se liga ao vídeo quando a descrição o
        dá como autor ou quando é autor de uma obra do vídeo (obras_da_ficha: as que a ficha já tem)."""
        descricao, titulo = r["ficha"].get("descricao", ""), r["titulo"]
        segs = segmentos(titulo, descricao)
        texto = SO_INSTRUMENTO.sub("guitarra portuguesa", titulo + "\n" + descricao)
        p_todos = achados(segs, self.idx_pessoas, nomes=True)
        do_texto = {self.pessoas_ok[c] for c, _, _ in p_todos if c in self.pessoas_ok and c not in self.so_em_creditos}
        com_grupo = lambda c: bool(self.grupos_de[self.pessoas_ok[c]] & (do_texto | set(pessoas_da_ficha)))
        p_ach = [(c, t, pp) for c, t, pp in p_todos
                 if c not in self.so_em_creditos or slug(t) == c or ("interprete" in pp and com_grupo(c))]
        o_ach = achados(segs, self.idx_obras)
        autoria = {"musica", "letra", "autor"}
        autores = defaultdict(set)
        for c, _, pp in p_ach:
            if c in self.pessoas_ok:
                for p in pp & autoria:
                    autores[p].add(self.pessoas_ok[c])
        nomeados = {self.pessoas_ok[c] for c, _, _ in p_ach if c in self.pessoas_ok}
        obras = list(dict.fromkeys(self.obras_ok[c] for c, _, _ in o_ach
                                   if c in self.obras_ok and self.autores.get(self.obras_ok[c], set()) & nomeados))
        e_autor = set().union(*autores.values()) | set().union(*[self.autores.get(o, set()) for o in [*obras, *obras_da_ficha]])
        # do vídeo: quem aparece num troço da descrição que não é de autoria nem técnico (voz, guitarra, sem rótulo) e, no
        # título, quem não é autor de nada do vídeo. Um grupo com nome de frase comum («Tempos de Coimbra», que é também um
        # programa da RTP) só pelo título ou por um crédito de intérprete.
        def conta(c, pp):
            i = self.pessoas_ok[c]
            if pp & (autoria | {"tecnico"}) or ("titulo" in pp and i in e_autor):
                return False
            if i in self.grupos and not PALAVRAS_DE_GRUPO.search(c):
                # um grupo com o nome de uma obra («Verdes Anos», de Carlos Paredes): o título é da peça, não do grupo
                if c in self.obras_ok:
                    return "interprete" in pp
                return bool(pp & {"titulo", "interprete"})
            return True
        do_video = {self.pessoas_ok[c] for c, _, pp in p_ach if c in self.pessoas_ok and conta(c, pp)}
        if len(do_video) > MAX_SOLTAS:  # ficha técnica de um disco inteiro: só o título e os créditos de intérprete
            do_video = {self.pessoas_ok[c] for c, _, pp in p_ach if c in self.pessoas_ok and conta(c, pp) and pp & {"titulo", "interprete"}}
        pessoas = list(dict.fromkeys(self.pessoas_ok[c] for c, _, _ in p_ach if c in self.pessoas_ok and self.pessoas_ok[c] in do_video))
        ambiguos = {self.partilhados[c] for c, _, _ in p_ach if c in self.partilhados}
        obras_amb = {self.obras_partilhadas[c] for c, _, _ in o_ach if c in self.obras_partilhadas}
        obras_amb |= {(self.obras_ok[c],) for c, _, _ in o_ach if c in self.obras_ok and self.obras_ok[c] not in obras}
        canal = r["ficha"].get("canal", "")
        origens = set(r["ficha"].get("origens") or [r["ficha"].get("origem", "")])
        no_titulo = {self.pessoas_ok[c] for c, t, _ in p_ach if c in self.pessoas_ok and t == segs[0][0]}
        contexto = bool(CONTEXTO.search(texto) or CONTEXTO_EM_COIMBRA.search(texto) or obras
                        or (re.search("coimbr", titulo, re.I) and re.search(_EM_COIMBRA, texto, re.I))
                        or origens & LISTAS_DO_FUNDADOR
                        or (EVENTOS.search(texto) and re.search("coimbr", texto + " " + canal, re.I))
                        or no_titulo & self.conta_no_titulo)
        doc = f"youtube:w{f.stem}"
        cit = lambda t: {"fonte": "youtube", "url": r["url"], "doc": doc, "citacao": t[:MAX_CITACAO * 2]}
        fontes, vistas = [cit(titulo.strip())], {titulo.strip()}
        for c, t, _ in p_ach + o_ach:
            liga = (c in self.pessoas_ok and self.pessoas_ok[c] in pessoas) or (c in self.obras_ok and self.obras_ok[c] in obras)
            if liga and t not in vistas:
                vistas.add(t)
                fontes.append(cit(t))
        # obra que não está no arquivo, com créditos na descrição: proposta para quem edita
        proposta = None
        creditos = [(t, sorted(pp)) for t, pp in segs[1:] if pp & autoria]
        if not obras and creditos:
            proposta = {"video": r["url"], "doc": doc, "titulo_video": titulo,
                        "titulo_proposto": titulo_da_obra(titulo, set(self.pessoas_ok) | set(self.partilhados)),
                        "musica": sorted(autores.get("musica", set()) | autores.get("autor", set())),
                        "letra": sorted(autores.get("letra", set()) | autores.get("autor", set())),
                        "creditos": [t for t, _ in creditos]}
        # nomes nos créditos de quem canta e toca que não são de nenhuma ficha (para quem edita decidir)
        sem_ficha = []
        for t, pp in segs[1:]:
            if "interprete" not in pp or ":" not in t:
                continue
            for nome in re.split(r",\s*|\s+e\s+|\s*/\s*|\s*&\s*", t.split(":", 1)[1]):
                nome = re.sub(r"\s*\(.*?\)", "", nome).strip(" .;-")
                palavras = nome.split()
                if not 2 <= len(palavras) <= 5 or not all(p[:1].isupper() or p.lower() in PARTICULAS for p in palavras):
                    continue
                if not achados([(nome, set())], self.idx_pessoas):
                    sem_ficha.append(nome)
        return {"pessoas": pessoas, "obras": obras, "fontes": fontes, "ambiguos": ambiguos, "obras_amb": obras_amb,
                "contexto": contexto, "proposta": proposta, "canal": canal, "sem_ficha": sem_ficha}


def assinada(m):
    """A ficha tem contribuições humanas assinadas ou já foi revista: não se mexe por script."""
    if m.get("estado_revisao") == "revisto" or m.get("notas_editoriais") or m.get("editorial") or m.get("contribuicoes"):
        return True
    return any(isinstance(x, dict) and (x.get("acrescentada") or x.get("editorial")) for x in m.get("fontes", []))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--simular", action="store_true")
    ap.add_argument("--enriquecer", action="store_true", help="completa as fichas do YouTube que já existem")
    ap.add_argument("--so", default="", help="só estes vídeos (ids do YouTube, separados por vírgulas)")
    a = ap.parse_args()
    so = {x.strip() for x in a.so.split(",") if x.strip()}
    cat = Catalogo()
    arquivados = {}
    for f in sorted(PASTA.glob("*.json")):
        r = ler_json(f)
        if r.get("metodo") == "pagina-do-video":
            arquivados[chave_endereco(r["url"])] = (f, r)

    por_ligar, obras_por_ligar, ligacoes, propostas, sem_ficha = Counter(), Counter(), Counter(), [], Counter()
    if a.enriquecer:
        mudadas, intocadas, sem_novidade = [], [], 0
        for fm in sorted((DADOS / "media").glob("*.json")):
            m = ler_json(fm)
            if not RE_YOUTUBE.search(m.get("url", "")) or chave_endereco(m["url"]) not in arquivados:
                continue
            f, r = arquivados[chave_endereco(m["url"])]
            if so and r["url"].rsplit("=", 1)[-1] not in so:
                continue
            x = cat.analisar(f, r, m.get("obras", []), m.get("pessoas", []))
            sem_ficha.update(x["sem_ficha"])
            if x["proposta"]:
                propostas.append(x["proposta"])
            novas_p = [p for p in x["pessoas"] if p not in m.get("pessoas", [])]
            novas_o = [o for o in x["obras"] if o not in m.get("obras", [])]
            por_ligar.update(x["ambiguos"])
            if not novas_p and not novas_o:
                sem_novidade += 1
                continue
            if assinada(m):
                intocadas.append((m["id"], novas_p, novas_o))
                continue
            ja_citadas = {c.get("citacao") for c in m.get("fontes", []) if isinstance(c, dict)}
            m.setdefault("pessoas", []).extend(novas_p)
            m.setdefault("obras", []).extend(novas_o)
            m.setdefault("fontes", []).extend(c for c in x["fontes"] if c["citacao"] not in ja_citadas)
            ligacoes.update(novas_p)
            mudadas.append((m["id"], novas_p, novas_o))
            if not a.simular:
                escrever_json(fm, m)
        print(f"{len(mudadas)} fichas {'a completar' if a.simular else 'completadas'}; {sem_novidade} sem nada a acrescentar; "
              f"{len(intocadas)} com contribuições humanas ou revistas (não se tocam)")
        for mid, p, o in mudadas:
            print(f"  + {mid}: {', '.join(p + o)}")
        for mid, p, o in intocadas:
            print(f"  ✎ {mid} (por decidir à mão): {', '.join(p + o)}")
    else:
        ja = {chave_endereco(ler_json(f).get("url", "")) for f in (DADOS / "media").glob("*.json")}
        ids_usados = {f.stem for f in (DADOS / "media").glob("*.json")}
        retirados = {chave_endereco(x.get("url")) for x in carregar_excluidos()}
        criadas, fora, ja_tinham = [], [], 0
        for chave, (f, r) in arquivados.items():
            vid = r["url"].rsplit("=", 1)[-1]
            if so and vid not in so:
                continue
            if chave in ja:
                ja_tinham += 1
                continue
            if chave in retirados:
                continue
            x = cat.analisar(f, r)
            sem_ficha.update(x["sem_ficha"])
            resumo =f"  {vid} | {r['titulo'][:70]} | {x['canal']} | {', '.join(x['pessoas']) or '—'} | {', '.join(x['obras'])}"
            if not x["contexto"]:
                fora.append(resumo)
                continue
            if x["proposta"]:
                propostas.append(x["proposta"])
            base_id = "yt-" + (slug(r["titulo"])[:60].rstrip("-") or vid.lower())
            mid, k = base_id, 2
            while mid in ids_usados:
                mid, k = f"{base_id}-{k}", k + 1
            ids_usados.add(mid)
            data = r.get("data", "")
            m = {"id": mid, "tipo": "video", "plataforma": "youtube", "url": r["url"], "titulo": r["titulo"], "data": "",
                 "pessoas": x["pessoas"], "obras": x["obras"], "gravacao": "",
                 "miniatura": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg", "fontes": x["fontes"],
                 "nota": f"Publicado no YouTube pelo canal «{x['canal']}»" + (f" a {data}" if data else "") + ". As pessoas e as "
                         "obras ligam-se pelo que a descrição do vídeo nomeia (decisão do fundador, 13-11-2026).",
                 "estado_revisao": "rascunho"}
            criadas.append(resumo)
            ligacoes.update(x["pessoas"])
            por_ligar.update(x["ambiguos"])
            obras_por_ligar.update(x["obras_amb"])
            if not a.simular:
                escrever_json(DADOS / "media" / f"{mid}.json", m)
        print(f"{len(criadas)} vídeos {'a catalogar' if a.simular else 'catalogados'}; {len(fora)} sem sinal de Canção de "
              f"Coimbra (ficam de fora); {ja_tinham} já tinham ficha")
        if a.simular:
            print("\n== a catalogar ==\n" + "\n".join(criadas))
            print("\n== de fora ==\n" + "\n".join(fora))
    print(f"\nPessoas ligadas: {', '.join(f'{i} ({n})' for i, n in ligacoes.most_common(25))}")
    if por_ligar:
        print("Nomes por ligar (mais de uma pessoa do arquivo com esse nome):")
        for ids, n in por_ligar.most_common():
            print(f"  {n}× → {', '.join(ids)}")
    if obras_por_ligar:
        print("Obras por ligar (título partilhado, ou nenhum autor nomeado no vídeo):")
        for ids, n in obras_por_ligar.most_common():
            print(f"  {n}× → {', '.join(ids)}")
    if sem_ficha:
        print("Nos créditos de quem canta e toca, sem ficha no arquivo (nome × vídeos):")
        print("  " + "; ".join(f"{n} ×{k}" for n, k in sem_ficha.most_common(60)))
    if propostas:
        print(f"{len(propostas)} obras propostas (créditos na descrição, obra fora do arquivo) → {PROPOSTAS.relative_to(ARQUIVO.parent)}")
        if not a.simular:
            PROPOSTAS.parent.mkdir(parents=True, exist_ok=True)
            antigas = json.loads(PROPOSTAS.read_text(encoding="utf-8")) if PROPOSTAS.exists() else []
            por_video = {p["video"]: p for p in antigas}
            por_video.update({p["video"]: p for p in propostas})
            PROPOSTAS.write_text(json.dumps(list(por_video.values()), ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
