"""Spotify pela API oficial: a chave fica só neste computador e serve para encontrar faixas e páginas de artista.

A chave fica fora do projeto, em ~/.arquivo-spotify.json, e nunca vai para o repositório nem para o site. No site só ficam
os endereços públicos das faixas, que continuam a funcionar mesmo que a chave deixe de existir.

Uso:
  python scripts/spotify.py guardar   # pede o Client ID e o Client secret (o que se escreve não aparece no ecrã)
  python scripts/spotify.py testar    # confirma que a chave funciona
  python scripts/spotify.py faixas [--simular] [--gravacao ID] [--plano FICHEIRO]
      Faixas das gravações (dados/gravacoes) ainda sem `media`: procura a mesma faixa, do mesmo intérprete, primeiro no
      álbum já ligado (`ligacoes.spotify`) ou num álbum com o mesmo título e intérprete, depois pela pesquisa de faixas.
      Cria dados/media/ouvir-<gravação>-<n>-spotify.json (fonte `spotify`, sem citação) e põe o id em faixas[k].media.
      Os pares duvidosos (intérprete diferente, artista do Spotify ainda não confirmado, título igual só sem parênteses,
      ao vivo) nunca se gravam sozinhos: saem na lista e ficam no plano com "estado": "duvidoso".
      --plano guarda tudo o que encontrou num ficheiro JSON, para rever antes de gravar.
  python scripts/spotify.py faixas --aplicar FICHEIRO
      Grava os pares com "estado": "aceite" de um plano revisto (sem pedir nada à API).
  python scripts/spotify.py album URL|ID
      Arquiva os dados públicos de um álbum (título, artistas, editora, data, faixas com os seus endereços) em
      arquivo/web/spotify/, como o discogs.py faz com o Discogs: as fichas da gravação e das faixas citam esse texto.
      Depois: python scripts/indexar.py --paginas
  python scripts/spotify.py artistas [--simular]
      Página de artista em `ligacoes` da pessoa ou grupo, só quando uma faixa ou um álbum já ligados a uma gravação dessa
      pessoa (mesmo título, mesmo intérprete) a identificam. Nomes partilhados no arquivo e pessoas com mais do que um
      perfil possível ficam por ligar e saem na lista.

Limites da API (Development Mode): a pesquisa aceita no máximo limit=10 e só há pedidos de um item (um álbum, uma faixa,
um artista). O script faz uma pausa entre pedidos e respeita o 429 (Retry-After).
Fichas com contribuições humanas assinadas ou marcadas «revisto» não se alteram: saem na lista.
"""
import argparse
import base64
import getpass
import json
import re
import stat
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from comum import DADOS, carregar_excluidos, chave_endereco, escrever_json, ler_json  # noqa: E402

CHAVE = Path.home() / ".arquivo-spotify.json"
AGENTE = {"User-Agent": "arquivo-cancao-coimbra"}
API = "https://api.spotify.com/v1/"
MERCADO = "PT"
PAUSA = 0.4          # segundos entre pedidos
ESPERA_MAXIMA = 300  # um 429 que peça mais do que isto pára o script


def pedir_json(pedido):
    with urllib.request.urlopen(pedido, timeout=30) as r:
        return json.load(r)


def token():
    if not CHAVE.exists():
        sys.exit("Ainda não há chave. Corra: python scripts/spotify.py guardar")
    c = json.loads(CHAVE.read_text(encoding="utf-8"))
    basico = base64.b64encode(f"{c['id']}:{c['segredo']}".encode()).decode()
    pedido = urllib.request.Request("https://accounts.spotify.com/api/token", data=b"grant_type=client_credentials",
                                    headers={**AGENTE, "Authorization": f"Basic {basico}", "Content-Type": "application/x-www-form-urlencoded"})
    return pedir_json(pedido)["access_token"]


def guardar():
    ident = input("Client ID: ").strip()
    segredo = getpass.getpass("Client secret (não aparece ao escrever): ").strip()
    if not ident or not segredo:
        sys.exit("Faltou um dos dois valores.")
    CHAVE.write_text(json.dumps({"id": ident, "segredo": segredo}), encoding="utf-8")
    CHAVE.chmod(stat.S_IRUSR | stat.S_IWUSR)
    print(f"Guardada em {CHAVE}, fora do projeto.")


def testar():
    q = urllib.parse.urlencode({"q": "Carlos Paredes", "type": "artist", "limit": 1})
    r = pedir_json(urllib.request.Request(f"https://api.spotify.com/v1/search?{q}", headers={**AGENTE, "Authorization": f"Bearer {token()}"}))
    nomes = [a["name"] for a in r["artists"]["items"]]
    print("A chave funciona:", ", ".join(nomes) or "(sem resultados)")


# ---------------------------------------------------------------- API

class Api:
    """Pedidos GET à API, um de cada vez, com pausa, novo token quando caduca e respeito pelo 429."""

    def __init__(self):
        self.acesso = None
        self.pedidos = 0
        self.memoria = {}
        self.avisos = []

    def obter(self, caminho, **params):
        url = API + caminho + ("?" + urllib.parse.urlencode(params) if params else "")
        if url in self.memoria:
            return self.memoria[url]
        for tentativa in range(8):
            if not self.acesso:
                self.acesso = token()
            time.sleep(PAUSA)
            pedido = urllib.request.Request(url, headers={**AGENTE, "Authorization": f"Bearer {self.acesso}"})
            try:
                with urllib.request.urlopen(pedido, timeout=30) as r:
                    self.pedidos += 1
                    dados = json.load(r)
            except urllib.error.HTTPError as e:
                if e.code == 429:
                    espera = int(e.headers.get("Retry-After") or 10)
                    self.avisos.append(f"429 em {caminho}: Retry-After {espera} s")
                    if espera > ESPERA_MAXIMA:
                        sys.exit(f"A API pediu para esperar {espera} s (429). Parei; tente mais tarde.")
                    print(f"  (a API pediu {espera} s de espera)", file=sys.stderr)
                    time.sleep(espera + 1)
                    continue
                if e.code == 401:
                    self.acesso = None
                    continue
                if e.code >= 500:
                    time.sleep(2 * (tentativa + 1))
                    continue
                corpo = e.read()[:300].decode("utf-8", "replace")
                self.avisos.append(f"erro {e.code} em {caminho}: {corpo}")
                print(f"  erro {e.code} em {caminho}: {corpo}", file=sys.stderr)
                self.memoria[url] = None
                return None
            except (urllib.error.URLError, TimeoutError):
                time.sleep(2 * (tentativa + 1))
                continue
            self.memoria[url] = dados
            return dados
        sys.exit(f"A API não respondeu: {caminho}")

    def procurar(self, tipo, consulta):
        r = self.obter("search", q=consulta, type=tipo, limit=10, market=MERCADO)  # Development Mode: limit ≤ 10
        return (r or {}).get(tipo + "s", {}).get("items", []) or []

    def faixas_do_album(self, album_id):
        faixas, desvio = [], 0
        while True:
            r = self.obter(f"albums/{album_id}/tracks", limit=50, offset=desvio, market=MERCADO)
            if not r:
                return faixas
            faixas += r.get("items", [])
            if not r.get("next"):
                return faixas
            desvio += 50


# ---------------------------------------------------------------- comparação

def sem_acentos(t):
    t = unicodedata.normalize("NFKD", t or "")
    return "".join(c for c in t if not unicodedata.combining(c))


def norm(t):
    t = sem_acentos((t or "").replace("°", "º")).lower().replace("&", " e ")  # «n°2» (grau) = «nº 2»
    return " ".join(re.sub(r"[^a-z0-9]+", " ", t).split())


def compacto(t):
    return norm(t).replace(" ", "")


RE_PARENTESES = re.compile(r"\s*\(([^)]*)\)")
# sufixos de versão que o Spotify junta ao título e que não mudam a faixa
RE_VERSAO = re.compile(r"\s*(?:[-–—]\s*|\(\s*)(?:(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed|izado|izada)?(?:\s+\d{4})?(?:\s+version)?"
                       r"|remasterizad[oa](?:\s+\d{4})?|mono|stereo|est[eé]reo|single version|vers[aã]o single)\s*\)?\s*$", re.I)
RE_AO_VIVO = re.compile(r"\s*(?:[-–—]\s*|\(\s*)(?:ao vivo|live|en vivo|en directo)\b[^)]*\)?\s*$", re.I)
RE_PARTICIPACAO = re.compile(r"\s*[(\[]\s*(?:feat\.?|ft\.?|featuring|com)\s[^)\]]*[)\]]|\s+(?:feat\.|ft\.)\s.*$", re.I)
GENERICOS = {"fado", "balada", "cancao", "serenata", "guitarrada", "guitarradas", "variacoes", "estudo", "fado corrido",
             "marcha", "valsa", "instrumental", "intro", "introducao", "despedida", "balada da despedida", "fado de coimbra",
             "cancao de coimbra", "balada de coimbra", "coimbra", "saudade", "minha mae", "mae", "primavera", "fado hilario"}
# «Variações em Ré Menor», «Marcha em Fá», «Estudo em Lá Maior», «Danças Portuguesas n.º 2»: há dezenas com o mesmo título,
# por isso só se aceitam dentro do mesmo álbum, nunca pela pesquisa de faixas
RE_GENERO_TOM = re.compile(r"^(?:variac\w*|valsa|estudo|marcha|fado|balada|fantasia|preludio|dancas?(?: portuguesas?)?|rapsodia|"
                           r"guitarradas?|minuete|bailados?|serenata|cancao|tema|improviso|chula|vira|corrido)"
                           r"(?: (?:em|de|do|da|sobre|n|no|o|op|e|maior|menor|sustenido|bemol|re|mi|fa|sol|la|si|\d+))*$")
FORMATOS_RECENTES = {"CD", "digital", "cassete", "DVD"}
PALAVRAS_VAZIAS = {"de", "do", "da", "dos", "das", "e", "o", "a", "os", "as"}


def generico(titulo):
    t = norm(RE_PARENTESES.sub("", titulo))
    return t in GENERICOS or bool(RE_GENERO_TOM.match(t))


def limpar_titulo_spotify(titulo):
    """(título sem sufixos de versão nem «feat.», ao_vivo)"""
    ao_vivo = False
    t = RE_PARTICIPACAO.sub("", titulo).strip()
    while True:
        m = RE_VERSAO.search(t) or RE_AO_VIVO.search(t)
        if not m:
            return t, ao_vivo
        if RE_AO_VIVO.search(t) and m.re is RE_AO_VIVO:
            ao_vivo = True
        t = t[:m.start()].strip()


def comparar_titulos(arquivo, spotify, nomes_artistas):
    """None se os títulos não coincidem; senão (aviso, ao_vivo), com aviso None quando coincidem sem dúvida.
    O que está entre parênteses no título do arquivo pode ser o intérprete (ex.: «Fado das Praias (José Mesquita)»)."""
    sp, ao_vivo = limpar_titulo_spotify(spotify)
    if compacto(arquivo) == compacto(sp) or compacto(arquivo) == compacto(spotify):
        return None, ao_vivo
    partes = RE_PARENTESES.findall(arquivo)
    arq_sem = RE_PARENTESES.sub("", arquivo).strip()
    sp_sem = RE_PARENTESES.sub("", sp).strip()
    if partes and compacto(arq_sem) == compacto(sp):
        if all(norm(n) in nomes_artistas for n in nomes_entre_parenteses(partes)):
            return None, ao_vivo
        return "título igual só sem o que está entre parênteses no arquivo", ao_vivo
    if compacto(arq_sem) and compacto(arq_sem) == compacto(sp_sem):
        return "título igual só sem os parênteses", ao_vivo
    return False


def quase_igual(arquivo, spotify):
    """Títulos que só diferem numa preposição ou numa letra («Frustação»): só servem para rever, dentro do mesmo álbum."""
    import difflib
    a, b = norm(arquivo), norm(limpar_titulo_spotify(spotify)[0])
    if not a or not b:
        return False
    if [x for x in a.split() if x not in PALAVRAS_VAZIAS] == [x for x in b.split() if x not in PALAVRAS_VAZIAS]:
        return True
    return len(a) >= 8 and difflib.SequenceMatcher(None, a.replace(" ", ""), b.replace(" ", "")).ratio() >= 0.93


def ano_de(album):
    return (album.get("release_date") or "")[:4]


# ---------------------------------------------------------------- dados do arquivo

CHAVES_HUMANAS = {"editorial", "acrescentada", "juntou", "distinta_de", "notas_editor", "nota_editor", "nota_editorial",
                  "notas_editoriais", "revisto_por"}


def tem_contribuicao(d):
    if isinstance(d, dict):
        return any(k in CHAVES_HUMANAS and v for k, v in d.items()) or any(tem_contribuicao(v) for v in d.values())
    if isinstance(d, list):
        return any(tem_contribuicao(v) for v in d)
    return False


def intocavel(d):
    """Motivo para não alterar uma ficha (ou None)."""
    if d.get("estado_revisao") == "revisto":
        return "marcada «revisto»"
    if tem_contribuicao(d):
        return "tem contribuições humanas assinadas"
    return None


class Arquivo:
    def __init__(self):
        self.pessoas = {}
        self.por_nome = {}
        for f in sorted((DADOS / "pessoas").glob("*.json")):
            p = ler_json(f)
            self.pessoas[p["id"]] = p
            for n in [p.get("nome", "")] + list(p.get("nomes_alternativos") or []):
                if norm(n):
                    self.por_nome.setdefault(norm(n), set()).add(p["id"])
        self.media = {}
        self.media_por_endereco = {}
        for f in (DADOS / "media").glob("*.json"):
            m = ler_json(f)
            self.media[m["id"]] = m
            self.media_por_endereco[chave_endereco(m.get("url", ""))] = m["id"]
        self.excluidos = {chave_endereco(x.get("url", "")) for x in carregar_excluidos()}
        self.gravacoes = {f.stem: ler_json(f) for f in sorted((DADOS / "gravacoes").glob("*.json"))}

    def nomes(self, pid):
        """Nomes normalizados; num grupo, também sem «grupo (de fado/fados)» à frente («Grupo de Fado Amanhecer» = «Amanhecer»)."""
        p = self.pessoas.get(pid) or {}
        nomes = {norm(n) for n in [p.get("nome", "")] + list(p.get("nomes_alternativos") or []) if norm(n)}
        if p.get("tipo") == "grupo":
            nomes |= {re.sub(r"^grupo (?:de fados? )?", "", n) for n in nomes}
        return {n for n in nomes if n}

    def e_artista(self, pid, artista):
        """O artista do Spotify é esta pessoa: o perfil já está nas ligacoes dela, ou o nome é o mesmo."""
        if artista.get("id") in self.artistas_ligados(pid):
            return True
        n = norm(artista.get("name", ""))
        if self.pessoas.get(pid, {}).get("tipo") == "grupo":
            n = re.sub(r"^grupo (?:de fados? )?", "", n)
        return n in self.nomes(pid)

    def nome(self, pid):
        return (self.pessoas.get(pid) or {}).get("nome", pid)

    def artistas_ligados(self, pid):
        return {m.group(1) for l in (self.pessoas.get(pid) or {}).get("ligacoes") or []
                for m in [re.search(r"open\.spotify\.com/(?:intl-[a-z-]+/)?artist/([A-Za-z0-9]{22})", l.get("url", ""))] if m}


def juntar_nomes(nomes):
    nomes = [n for n in nomes if n]
    return nomes[0] if len(nomes) == 1 else ", ".join(nomes[:-1]) + " e " + nomes[-1] if nomes else ""


def id_album(url):
    m = re.search(r"open\.spotify\.com/(?:intl-[a-z-]+/)?album/([A-Za-z0-9]{22})", url or "")
    return m.group(1) if m else None


# ---------------------------------------------------------------- faixas

def pessoas_da_faixa(arq, candidatos, faixa_sp):
    """Ids do arquivo (entre os intérpretes da gravação) cujo nome é o de um artista da faixa, pela ordem do Spotify."""
    ids = []
    for a in faixa_sp.get("artists", []):
        for pid in candidatos:
            if arq.e_artista(pid, a) and pid not in ids:
                ids.append(pid)
    return ids


NAO_CONFIRMADO = "artista do Spotify ainda não confirmado por um álbum, uma ligação ou outros títulos (homónimos?)"


def nomes_entre_parenteses(partes):
    """«(António Brojo, António Portugal)» → ["António Brojo", "António Portugal"]"""
    return [n.strip() for p in partes for n in re.split(r",\s*|\s+e\s+|\s*&\s*", p) if n.strip()]


def mesmo_titulo_de_album(album, gravacao):
    a, g = compacto(album or ""), compacto(gravacao or "")
    return bool(g) and (a == g or compacto(RE_PARENTESES.sub("", album or "")) == g)


def anos_compativeis(album, g):
    """O álbum pode ser a mesma edição: no mesmo ano (±1). Num formato antigo (78 rpm, EP, LP) também uma reedição posterior."""
    ano, ano_g = ano_de(album), (g.get("ano") or "")[:4]
    if not ano or not ano_g:
        return True
    if abs(int(ano) - int(ano_g)) <= 1:
        return True
    return g.get("formato") not in FORMATOS_RECENTES and ano > ano_g


def disco_recente(g):
    return g.get("formato") in FORMATOS_RECENTES or (g.get("ano") or "0") >= "1990"


def procurar_faixas(arq, api, gravacoes):
    plano, sem = [], []
    confirmados = {}  # pessoa → ids de artista confirmados (álbum ligado, álbum com o mesmo título, ligacoes da pessoa)
    for pid in arq.pessoas:
        if arq.artistas_ligados(pid):
            confirmados[pid] = set(arq.artistas_ligados(pid))

    for g in gravacoes:
        faltam = [(k, fx) for k, fx in enumerate(g.get("faixas") or []) if not fx.get("media")]
        if not faltam:
            continue
        interpretes = [i.get("pessoa") for i in g.get("interpretes") or [] if i.get("pessoa") in arq.pessoas]
        grupos_interpretes = [p for p in interpretes if arq.pessoas[p].get("tipo") == "grupo"]
        repetidos = {compacto(fx.get("titulo", "")) for fx in g.get("faixas") or []
                     if [compacto(x.get("titulo", "")) for x in g.get("faixas") or []].count(compacto(fx.get("titulo", ""))) > 1}
        print(f"\n== {g['id']} — {g.get('titulo')} ({g.get('ano') or 's/d'}, {g.get('formato')}) — {len(faltam)} faixa(s) sem media")

        # 1. álbum: o já ligado, ou um com o mesmo título, o mesmo intérprete e um ano compatível
        albuns = []
        ligado = id_album((g.get("ligacoes") or {}).get("spotify"))
        if ligado:
            al = api.obter(f"albums/{ligado}", market=MERCADO)
            if al:
                albuns.append(("álbum já ligado à gravação", al))
        else:
            for pid in interpretes[:2]:
                for al in api.procurar("album", f'album:"{g["titulo"].replace(chr(34), "")}" artist:"{arq.nome(pid)}"'):
                    if not mesmo_titulo_de_album(al["name"], g["titulo"]):
                        continue
                    if not any(arq.e_artista(p, a) for a in al.get("artists", []) for p in interpretes):
                        continue
                    if not anos_compativeis(al, g):
                        print(f"   (álbum «{al['name']}» ({ano_de(al)}) com o mesmo título, mas de outro ano: posto de parte)")
                        continue
                    if all(al["id"] != x[1]["id"] for x in albuns):
                        albuns.append(("álbum com o mesmo título e intérprete", al))
                if albuns:
                    break
        faixas_album = []
        for origem, al in albuns:
            for a in al.get("artists", []):
                for pid in interpretes:
                    if arq.e_artista(pid, a):
                        confirmados.setdefault(pid, set()).add(a["id"])
            for t in api.faixas_do_album(al["id"]):
                faixas_album.append((origem, al, t))
            print(f"   {origem}: «{al['name']}» ({ano_de(al)}) de {juntar_nomes([a['name'] for a in al.get('artists', [])])}"
                  f" — {al['id']}")

        for k, fx in faltam:
            titulo = fx.get("titulo", "")
            partes = RE_PARENTESES.findall(titulo)
            nomes_p = nomes_entre_parenteses(partes)
            pessoas_parenteses = [pid for n in nomes_p for pid in arq.por_nome.get(norm(n), ())]
            candidatos = list(dict.fromkeys(pessoas_parenteses + interpretes))
            nomes_cand = set().union(*[arq.nomes(p) for p in candidatos]) if candidatos else set()
            achados = []
            # 1. no álbum (título igual; quase igual só para rever)
            for origem, al, t in faixas_album:
                nomes_t = {norm(a["name"]) for a in t.get("artists", [])}
                r = comparar_titulos(titulo, t["name"], nomes_t | nomes_cand)
                if r is False:
                    if quase_igual(RE_PARENTESES.sub("", titulo) if pessoas_parenteses else titulo, t["name"]):
                        r = ("título quase igual no mesmo álbum", limpar_titulo_spotify(t["name"])[1])
                    else:
                        continue
                achados.append({"via": origem, "faixa": t, "album": al, "aviso": r[0], "ao_vivo": r[1]})
            # 2. pesquisa de faixas: nunca para títulos genéricos («Variações em Ré Menor»), a não ser que o Spotify
            #    credite dois ou mais intérpretes da gravação (o mesmo conjunto)
            gen = generico(titulo)
            if not achados and compacto(titulo) not in repetidos and not (gen and faixas_album):
                quem = (pessoas_parenteses or interpretes[:1]) + [p for p in interpretes[1:2] if p not in pessoas_parenteses]
                for pid in quem:
                    titulo_q = RE_PARENTESES.sub("", titulo).replace('"', "").strip() if pessoas_parenteses else titulo.replace('"', "")
                    for t in api.procurar("track", f'track:"{titulo_q}" artist:"{arq.nome(pid)}"'):
                        creditados = [p for p in candidatos if any(arq.e_artista(p, a) for a in t.get("artists", []))]
                        if not creditados:
                            continue
                        if gen and len([p for p in creditados if p in interpretes]) < 2:
                            continue
                        r = comparar_titulos(titulo, t["name"], {norm(a["name"]) for a in t.get("artists", [])} | nomes_cand)
                        if r is False:
                            continue
                        al = t.get("album") or {}
                        if g.get("ano") and ano_de(al) and ano_de(al) < g["ano"][:4]:
                            continue  # editado antes do disco: não pode ser a mesma gravação
                        achados.append({"via": "pesquisa de faixas", "faixa": t, "album": al, "aviso": r[0], "ao_vivo": r[1]})
                    if achados:
                        break
            if not achados:
                sem.append({"gravacao": g["id"], "n": fx.get("n"), "titulo": titulo})
                print(f"   – {fx.get('n')}. {titulo}: sem correspondência")
                continue

            def ordem(a):
                al = a["album"]
                return (a["aviso"] is not None,
                        not mesmo_titulo_de_album(al.get("name"), g.get("titulo")),
                        a["ao_vivo"],
                        bool(g.get("ano")) and ano_de(al) != (g.get("ano") or "")[:4],
                        al.get("album_type") == "compilation",
                        al.get("release_date") or "9999")
            achados.sort(key=ordem)
            melhor = achados[0]
            t, al = melhor["faixa"], melhor["album"]
            artistas = [a["name"] for a in t.get("artists", [])]
            artistas_n = {norm(a) for a in artistas}
            ids = pessoas_da_faixa(arq, candidatos, t)
            # num álbum já identificado, um grupo intérprete pode vir com um nome mais comprido
            # («Grupo de Fados Coimbra _ Toada Coimbrã» = Toada Coimbrã)
            credito_alargado = False
            if not ids and melhor["via"] != "pesquisa de faixas":
                for pid in grupos_interpretes:
                    for nome_g in arq.nomes(pid):
                        if len(nome_g.split()) >= 2 and any(re.search(rf"(?:^| ){re.escape(nome_g)}(?: |$)", n) for n in artistas_n):
                            ids, credito_alargado = [pid], True
            mesmo_album = melhor["via"] != "pesquisa de faixas" or (mesmo_titulo_de_album(al.get("name"), g.get("titulo"))
                                                                     and anos_compativeis(al, g))
            album_ao_vivo = bool(re.search(r"\b(ao vivo|live)\b", norm(al.get("name", ""))))
            duvidas = []
            if melhor["aviso"]:
                duvidas.append(melhor["aviso"])
            if len([a for a in achados if a["aviso"] is None and a["album"].get("id") == al.get("id")]) > 1:
                duvidas.append("mais do que uma faixa com este título no mesmo álbum")
            if melhor["ao_vivo"] and not (mesmo_album and album_ao_vivo):
                duvidas.append("na plataforma é uma versão ao vivo")
            # intérprete: o que o arquivo diz entre parênteses tem de estar nos créditos do Spotify
            nomes_p_pessoas = [n for n in nomes_p if norm(n) in arq.por_nome or norm(n) in artistas_n]
            if nomes_p_pessoas:
                creditado = [n for n in nomes_p_pessoas
                             if norm(n) in artistas_n or any(arq.e_artista(pid, a) for pid in arq.por_nome.get(norm(n), ())
                                                             for a in t.get("artists", []))]
                if not creditado:
                    duvidas.append(f"intérprete diferente: o arquivo diz {juntar_nomes(nomes_p_pessoas)}, o Spotify credita "
                                   f"{juntar_nomes(artistas)}")
            elif not ids:
                duvidas.append(f"o Spotify credita a faixa a {juntar_nomes(artistas)}, que não é intérprete da gravação no arquivo")
            if melhor["via"] == "pesquisa de faixas":
                ids_artista = {a["id"] for a in t.get("artists", []) if any(arq.e_artista(p, a) for p in ids)}
                if not any(ids_artista & confirmados.get(p, set()) for p in ids):
                    duvidas.append(NAO_CONFIRMADO)
                if not mesmo_album and disco_recente(g):
                    duvidas.append(f"outro disco («{al.get('name')}», {ano_de(al)}) de uma gravação recente: provavelmente outra gravação")
            outras = len({a["faixa"]["id"] for a in achados}) - 1

            sp_titulo = t["name"]
            nomes_titulo = [arq.nome(p) for p in ids] or nomes_p_pessoas or artistas
            titulo_limpo = RE_PARENTESES.sub("", titulo).strip() if nomes_p_pessoas and len(nomes_p_pessoas) == len(nomes_p) else titulo
            ano = ano_de(al)
            if mesmo_album:
                if melhor["ao_vivo"]:
                    nota = f"Identificado pelo título na plataforma: na plataforma o título traz «(Ao Vivo)»: «{sp_titulo}», do álbum «{al.get('name')}»"
                else:
                    nota = f"Identificado pelo título na plataforma: faixa «{sp_titulo}» do álbum «{al.get('name')}»"
                nota += f" ({ano})." if ano else "."
            else:
                nota = (f"Identificado pelo título na plataforma: faixa «{sp_titulo}» de {juntar_nomes(artistas)}, do álbum «{al.get('name')}»"
                        + (f" ({ano})" if ano else "") + "; não é o mesmo disco, e a plataforma não diz se é a mesma gravação.")
            if credito_alargado or (not ids and not nomes_p_pessoas):
                nota += f" O Spotify credita-a a {juntar_nomes(artistas)}."
            media_id = f"ouvir-{g['id']}-{fx.get('n')}-spotify"
            entrada = {
                "estado": "duvidoso" if duvidas else "aceite",
                "duvidas": duvidas,
                "gravacao": g["id"], "k": k, "n": fx.get("n"), "titulo_arquivo": titulo,
                "via": melhor["via"], "outras_versoes": outras,
                "spotify": {"faixa": t["id"], "titulo": sp_titulo, "artistas": [{"id": a["id"], "nome": a["name"]} for a in t.get("artists", [])],
                            "album": al.get("name"), "album_id": al.get("id"), "ano": ano, "tipo_album": al.get("album_type")},
                "media": {"id": media_id, "titulo": f"{titulo_limpo} — {juntar_nomes(nomes_titulo)}",
                          "pessoas": ids, "obras": [fx["obra"]] if fx.get("obra") else [], "nota": nota},
            }
            if melhor["via"] == "álbum com o mesmo título e intérprete":
                entrada["album_da_gravacao"] = al.get("id")
            entrada["artistas_arquivo"] = {p: [a["id"] for a in t.get("artists", []) if arq.e_artista(p, a)] for p in ids}
            plano.append(entrada)

        # a mesma faixa do Spotify para duas faixas do arquivo: nenhuma serve
        usos = {}
        for e in plano:
            if e["gravacao"] == g["id"]:
                usos.setdefault(e["spotify"]["faixa"], []).append(e)
        for lista in usos.values():
            if len(lista) > 1:
                for e in lista:
                    e["duvidas"].append("a mesma faixa do Spotify corresponde a várias faixas do arquivo")
                    e["estado"] = "duvidoso"
        for e in plano:
            if e["gravacao"] != g["id"]:
                continue
            sp = e["spotify"]
            print(f"   {'✓' if not e['duvidas'] else '?'} {e['n']}. {e['titulo_arquivo']}  →  «{sp['titulo']}» de "
                  f"{juntar_nomes([a['nome'] for a in sp['artistas']])}, «{sp['album']}» ({sp['ano']}) [{e['via']}"
                  f"{'; +' + str(e['outras_versoes']) + ' versões' if e['outras_versoes'] else ''}]")
            for d in e["duvidas"]:
                print(f"       ? {d}")
        usadas = {e["spotify"]["faixa"] for e in plano if e["gravacao"] == g["id"]}
        restam = [t["name"] for _, _, t in faixas_album if t["id"] not in usadas]
        if restam:
            print(f"   (faixas do álbum que não correspondem a nenhuma faixa sem media: {' | '.join(restam)})")

    # Um artista do Spotify com dois ou mais títulos diferentes (não genéricos) iguais aos das gravações da mesma pessoa no
    # arquivo fica confirmado: um homónimo não grava os mesmos temas da Canção de Coimbra.
    titulos = {}
    for e in plano:
        if set(e["duvidas"]) <= {NAO_CONFIRMADO} and not generico(e["titulo_arquivo"]):
            for pid, aids in e["artistas_arquivo"].items():
                for aid in aids:
                    titulos.setdefault((pid, aid), set()).add(compacto(RE_PARENTESES.sub("", e["titulo_arquivo"])))
    confirmados_agora = {}
    for e in plano:
        if NAO_CONFIRMADO not in e["duvidas"]:
            continue
        n = max((len(titulos.get((pid, aid), ())) for pid, aids in e["artistas_arquivo"].items() for aid in aids), default=0)
        if n >= 2:
            e["duvidas"].remove(NAO_CONFIRMADO)
            e["confirmado_por_titulos"] = n
            if not e["duvidas"]:
                e["estado"] = "aceite"
            for pid, aids in e["artistas_arquivo"].items():
                for aid in aids:
                    if len(titulos.get((pid, aid), ())) >= 2:
                        confirmados_agora[(pid, aid)] = len(titulos[(pid, aid)])
    if confirmados_agora:
        print("\nArtistas confirmados por dois ou mais títulos iguais aos do arquivo:")
        for (pid, aid), n in sorted(confirmados_agora.items()):
            print(f"   {pid} = {aid} ({n} títulos)")
    return plano, sem


def remendar_media(texto, k, lista):
    """Troca só a lista `media` da faixa k num JSON escrito à mão (o resultado confere-se depois)."""
    inicio = texto.find('"faixas"')
    if inicio < 0:
        return None
    achados = list(re.finditer(r'"media":\s*\[[^\]]*\]', texto[inicio:]))
    if k >= len(achados):
        return None
    m = achados[k]
    a, b = inicio + m.start(), inicio + m.end()
    linha = texto.rfind("\n", 0, a) + 1
    recuo = re.match(r"[ \t]*", texto[linha:]).group(0)
    if re.search(r'"media": \["', texto):
        novo = '"media": [' + ", ".join(json.dumps(x, ensure_ascii=False) for x in lista) + "]"
    else:
        novo = '"media": [\n' + ",\n".join(f'{recuo}  {json.dumps(x, ensure_ascii=False)}' for x in lista) + f"\n{recuo}]"
    return texto[:a] + novo + texto[b:]


def gravar_json_existente(caminho, novo_dados, remendo=None):
    """Grava uma ficha que já existe mudando só o necessário. Se o ficheiro estiver na forma dos scripts (indent 2),
    reescreve-o; se foi escrito à mão, aplica o remendo de texto e confere que o resultado é exatamente o esperado.
    Devolve True, ou None se não conseguiu (fica para editar à mão)."""
    texto = caminho.read_text(encoding="utf-8").replace("\r\n", "\n")
    atual = json.loads(texto)
    if texto == json.dumps(atual, ensure_ascii=False, indent=2) + "\n":
        escrever_json(caminho, novo_dados)
        return True
    if remendo:
        novo = remendo(texto)
        if novo and json.loads(novo) == novo_dados:
            tmp = caminho.with_name(caminho.name + ".spotify.tmp")
            tmp.write_text(novo, encoding="utf-8", newline="\n")
            tmp.replace(caminho)
            return True
    return None


def aplicar_faixas(plano):
    arq = Arquivo()
    criadas, ligadas, por_fazer, albuns = [], [], [], []
    for e in plano:
        if e.get("estado") != "aceite":
            continue
        caminho_g = DADOS / "gravacoes" / f"{e['gravacao']}.json"
        g = ler_json(caminho_g)
        motivo = intocavel(g)
        if motivo:
            por_fazer.append(f"{e['gravacao']} faixa {e['n']}: gravação {motivo}")
            continue
        fx = (g.get("faixas") or [])[e["k"]] if e["k"] < len(g.get("faixas") or []) else None
        if not fx or fx.get("n") != e["n"] or fx.get("titulo") != e["titulo_arquivo"]:
            por_fazer.append(f"{e['gravacao']} faixa {e['n']}: a faixa mudou desde a simulação")
            continue
        if fx.get("media"):
            por_fazer.append(f"{e['gravacao']} faixa {e['n']}: entretanto já tem media")
            continue
        url = f"https://open.spotify.com/track/{e['spotify']['faixa']}"
        chave = chave_endereco(url)
        if chave in arq.excluidos:
            por_fazer.append(f"{e['gravacao']} faixa {e['n']}: {url} foi retirado do catálogo por um editor")
            continue
        media_id = arq.media_por_endereco.get(chave)
        if not media_id:
            media_id = e["media"]["id"]
            if media_id in arq.media or (DADOS / "media" / f"{media_id}.json").exists():
                por_fazer.append(f"{e['gravacao']} faixa {e['n']}: já existe uma ficha {media_id} com outro endereço")
                continue
            ficha = {
                "id": media_id, "tipo": "audio", "plataforma": "spotify", "url": url,
                "titulo": e["media"]["titulo"], "data": "",
                "pessoas": e["media"]["pessoas"], "obras": e["media"]["obras"], "gravacao": e["gravacao"],
                "fontes": [{"fonte": "spotify", "url": url}],
                "nota": e["media"]["nota"], "estado_revisao": "rascunho",
            }
            escrever_json(DADOS / "media" / f"{media_id}.json", ficha)
            arq.media[media_id] = ficha
            arq.media_por_endereco[chave] = media_id
            criadas.append(media_id)
        novo = json.loads(json.dumps(g))
        novo["faixas"][e["k"]]["media"] = list(fx.get("media") or []) + [media_id]
        lista = novo["faixas"][e["k"]]["media"]
        if "media" not in fx:
            ok = gravar_json_existente(caminho_g, novo)
        else:
            ok = gravar_json_existente(caminho_g, novo, lambda texto, k=e["k"], lista=lista: remendar_media(texto, k, lista))
        if ok:
            ligadas.append(f"{e['gravacao']} faixa {e['n']} → {media_id}")
        else:
            por_fazer.append(f"{e['gravacao']} faixa {e['n']}: ficheiro escrito à mão; pôr «{media_id}» em faixas[{e['k']}].media com o Edit")
        if e.get("album_da_gravacao"):
            albuns.append((e["gravacao"], e["album_da_gravacao"]))
    # álbum com o mesmo título, intérprete e ano: fica em ligacoes.spotify da gravação, se estiver vazio
    for gid, alb in dict(albuns).items():
        caminho_g = DADOS / "gravacoes" / f"{gid}.json"
        g = ler_json(caminho_g)
        if intocavel(g) or not isinstance(g.get("ligacoes"), dict) or g["ligacoes"].get("spotify"):
            continue
        novo = json.loads(json.dumps(g))
        novo["ligacoes"]["spotify"] = f"https://open.spotify.com/album/{alb}"
        if gravar_json_existente(caminho_g, novo):
            print(f"álbum ligado à gravação {gid}: {novo['ligacoes']['spotify']}")
        else:
            por_fazer.append(f"{gid}: ficheiro escrito à mão; pôr ligacoes.spotify = https://open.spotify.com/album/{alb} com o Edit")
    print(f"\nFichas criadas: {len(criadas)}; faixas ligadas: {len(ligadas)}")
    for l in ligadas:
        print("  ", l)
    if por_fazer:
        print("\nPor fazer (ver à mão):")
        for l in por_fazer:
            print("  ", l)


def faixas(args):
    if args.aplicar:
        aplicar_faixas(ler_json(args.aplicar)["faixas"])
        return
    arq = Arquivo()
    api = Api()
    gravacoes = [g for gid, g in arq.gravacoes.items() if not args.gravacao or gid in args.gravacao]
    intocaveis = [(g["id"], intocavel(g)) for g in gravacoes if intocavel(g) and any(not fx.get("media") for fx in g.get("faixas") or [])]
    gravacoes = [g for g in gravacoes if not intocavel(g)]
    plano, sem = procurar_faixas(arq, api, gravacoes)
    aceites = [e for e in plano if e["estado"] == "aceite"]
    duvidosos = [e for e in plano if e["estado"] == "duvidoso"]
    print(f"\nFaixas com correspondência segura: {len(aceites)}; duvidosas: {len(duvidosos)}; sem correspondência: {len(sem)}")
    print(f"Pedidos à API: {api.pedidos}")
    for g, motivo in intocaveis:
        print(f"Não mexi em {g}: {motivo}")
    for a in api.avisos:
        print("Aviso da API:", a)
    if args.plano:
        escrever_json(args.plano, {"faixas": plano, "sem_correspondencia": sem, "intocaveis": intocaveis})
        print(f"Plano guardado em {args.plano}")
    if not args.simular:
        aplicar_faixas(plano)


# ---------------------------------------------------------------- artistas

def artistas(args):
    arq = Arquivo()
    api = Api()
    provas = {}  # (pessoa, id do artista) → [prova]
    nomes_artista = {}

    def juntar(pid, artistas_sp, prova):
        for a in artistas_sp:
            if arq.e_artista(pid, a):
                provas.setdefault((pid, a["id"]), []).append(prova)
                nomes_artista[a["id"]] = a["name"]

    # faixas já ligadas a uma gravação (fichas spotify em dados/media)
    for m in arq.media.values():
        if m.get("plataforma") != "spotify" or not m.get("gravacao"):
            continue
        tid = re.search(r"/track/([A-Za-z0-9]{22})", m.get("url", ""))
        g = arq.gravacoes.get(m["gravacao"])
        if not tid or not g:
            continue
        t = api.obter(f"tracks/{tid.group(1)}", market=MERCADO)
        if not t:
            continue
        interpretes = {i.get("pessoa") for i in g.get("interpretes") or []}
        for pid in m.get("pessoas") or []:
            if pid in interpretes:
                juntar(pid, t.get("artists", []), f"faixa «{t['name']}» ({m['id']}), gravação {g['id']}")
    # álbuns já ligados às gravações
    for g in arq.gravacoes.values():
        alb = id_album((g.get("ligacoes") or {}).get("spotify"))
        if not alb:
            continue
        al = api.obter(f"albums/{alb}", market=MERCADO)
        if not al:
            continue
        for i in g.get("interpretes") or []:
            if i.get("pessoa") in arq.pessoas:
                juntar(i["pessoa"], al.get("artists", []), f"álbum «{al['name']}» ({ano_de(al)}), gravação {g['id']}")

    por_pessoa = {}
    for (pid, aid), pr in provas.items():
        por_pessoa.setdefault(pid, {})[aid] = pr
    ligar, relatorio = [], []
    for pid, cands in sorted(por_pessoa.items()):
        ja = arq.artistas_ligados(pid)
        if ja:
            if not set(cands) <= ja:
                relatorio.append(f"{pid}: já tem {sorted(ja)}; as provas apontam também para {sorted(set(cands) - ja)}")
            continue
        partilhados = [n for n in arq.nomes(pid) if len(arq.por_nome.get(n, ())) > 1]
        if partilhados:
            relatorio.append(f"{pid}: nome partilhado no arquivo ({', '.join(partilhados)}); candidatos {sorted(cands)}")
            continue
        if len(cands) > 1:
            relatorio.append(f"{pid}: mais do que um perfil possível: " + "; ".join(f"{a} ({nomes_artista[a]})" for a in cands))
            continue
        aid, pr = next(iter(cands.items()))
        motivo = intocavel(arq.pessoas[pid])
        if motivo:
            relatorio.append(f"{pid}: ficha {motivo}; candidato {aid} ({nomes_artista[aid]})")
            continue
        alb = api.obter(f"artists/{aid}/albums", limit=10, include_groups="album,single,compilation", market=MERCADO) or {}
        exemplos = [f"{x['name']} ({ano_de(x)})" for x in alb.get("items", [])]
        ligar.append((pid, aid, pr, exemplos))

    print(f"Pessoas a ligar: {len(ligar)}")
    for pid, aid, pr, exemplos in ligar:
        print(f"  {pid} → https://open.spotify.com/artist/{aid} ({nomes_artista[aid]})")
        print(f"      prova: {pr[0]}" + (f" (+{len(pr) - 1})" if len(pr) > 1 else ""))
        print(f"      no Spotify: {'; '.join(exemplos)}")
    if relatorio:
        print("\nPor decidir:")
        for l in relatorio:
            print("  ", l)
    print(f"\nPedidos à API: {api.pedidos}")
    for a in api.avisos:
        print("Aviso da API:", a)
    if args.simular:
        return
    feitos = []
    for pid, aid, _, _ in ligar:
        caminho = DADOS / "pessoas" / f"{pid}.json"
        p = ler_json(caminho)
        if intocavel(p) or arq.artistas_ligados(pid):
            continue
        novo = json.loads(json.dumps(p))
        novo.setdefault("ligacoes", [])
        novo["ligacoes"].append({"rotulo": "Spotify", "url": f"https://open.spotify.com/artist/{aid}"})
        if gravar_json_existente(caminho, novo):
            feitos.append(pid)
        else:
            print(f"   {pid}: ficheiro escrito à mão; acrescentar a ligação com o Edit")
    print(f"Ligações gravadas: {len(feitos)}")


def mmss(ms):
    s = round((ms or 0) / 1000)
    return f"{s // 60}:{s % 60:02d}"


def album(ref):
    """Arquiva um álbum do Spotify como texto (arquivo/web/spotify/<resumo do URL>.json) e mostra-o."""
    import hashlib
    import html as html_lib
    from datetime import datetime, timezone
    from comum import ARQUIVO
    m = re.search(r"album[/:]([A-Za-z0-9]{22})", ref) or re.fullmatch(r"([A-Za-z0-9]{22})", ref.strip())
    if not m:
        sys.exit("Endereço ou identificador de álbum inválido.")
    ident, api = m.group(1), Api()
    a = api.obter(f"albums/{ident}", market=MERCADO)
    if not a:
        sys.exit("O Spotify não devolveu este álbum.")
    faixas = api.faixas_do_album(ident)
    url = f"https://open.spotify.com/album/{ident}"
    nomes = lambda lista: ", ".join(x.get("name", "") for x in lista or [])
    linhas = [f"Álbum Spotify {ident}", f"Título: {a.get('name', '')}", f"Artistas: {nomes(a.get('artists'))}",
              f"Editora: {a.get('label', '')}", f"Data: {a.get('release_date', '')}", f"Tipo: {a.get('album_type', '')}",
              f"Faixas: {len(faixas)}"]
    for fx in faixas:
        linhas.append(f"{fx.get('track_number')}. {fx.get('name', '')} — {nomes(fx.get('artists'))} ({mmss(fx.get('duration_ms'))}) "
                      f"https://open.spotify.com/track/{fx.get('id')}")
    for c in a.get("copyrights") or []:
        linhas.append(f"Direitos ({c.get('type', '')}): {c.get('text', '')}")
    texto = "\n".join(linhas)
    reg = {"url": url, "fonte": "spotify", "titulo": a.get("name", ""), "data": a.get("release_date", ""),
           "obtido_em": datetime.now(timezone.utc).isoformat(timespec="seconds"), "metodo": "api", "texto": texto,
           "html": "".join(f"<p>{html_lib.escape(l)}</p>" for l in linhas)}
    pasta = ARQUIVO / "web" / "spotify"
    pasta.mkdir(parents=True, exist_ok=True)
    (pasta / (hashlib.sha1(url.encode()).hexdigest()[:16] + ".json")).write_text(json.dumps(reg, ensure_ascii=False, indent=1), encoding="utf-8")
    print(texto)
    print(f"\nArquivado em arquivo/web/spotify/. Corra python scripts/indexar.py --paginas")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] in ("faixas", "artistas"):
        ap = argparse.ArgumentParser(prog=f"spotify.py {sys.argv[1]}")
        ap.add_argument("--simular", action="store_true", help="só mostra; não grava nada")
        if sys.argv[1] == "faixas":
            ap.add_argument("--gravacao", nargs="*", help="só estas gravações (ids)")
            ap.add_argument("--plano", help="guardar o que encontrou neste ficheiro JSON")
            ap.add_argument("--aplicar", help="gravar os pares «aceite» deste plano (sem pedir nada à API)")
        args = ap.parse_args(sys.argv[2:])
        (faixas if sys.argv[1] == "faixas" else artistas)(args)
    else:
        if len(sys.argv) > 2 and sys.argv[1] == "album":
            album(sys.argv[2]); sys.exit(0)
        {"guardar": guardar, "testar": testar}.get(sys.argv[1] if len(sys.argv) > 1 else "", lambda: sys.exit(__doc__))()
