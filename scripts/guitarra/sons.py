"""Faz os sons da guitarra da página inicial (site/som/guitarra/1.mp3 … 6.mp3, da 1.ª à 6.ª ordem) a partir das cordas
soltas gravadas pelo fundador numa guitarra de Coimbra (scripts/guitarra/cordas-soltas/: «finas» são as duas cordas finas
da ordem; «bordao», o bordão e a fina).

Para cada ordem: corta o silêncio antes do som (fica o ataque da unha), deixa a corda soar até quase se apagar, com um
desvanecer no fim, junta os dois canais e grava em MP3 mono, que todos os browsers leem. O ganho é o mesmo para as seis,
para o equilíbrio entre ordens ficar como foi gravado. Afinação medida nas gravações (13-11-2026): 1.ª lá4, 2.ª sol4,
3.ª ré4 (pares em uníssono); 4.ª lá3 + lá4, 5.ª sol3 + sol4, 6.ª dó3 + dó4 (bordão e fina à oitava); Lá = 440 Hz.

Precisa do ffmpeg. Uso: python scripts/guitarra/sons.py
"""
import array
import math
import shutil
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
ORIGEM = RAIZ / "scripts" / "guitarra" / "cordas-soltas"
DESTINO = RAIZ / "site" / "som" / "guitarra"
SR = 48000
DURACAO = {1: 4.5, 2: 5.0, 3: 5.0, 4: 7.0, 5: 7.0, 6: 7.0}  # segundos: as finas apagam-se mais depressa que os bordões
DESVANECER = 1.2
PICO_DB = -1.0  # o pico mais alto das seis fica aqui; as outras recebem o mesmo ganho


def amostras(f):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"],
                         capture_output=True, check=True).stdout
    a = array.array("h")
    a.frombytes(raw)
    return a


def inicio(a):
    """Onde começa o som: a média do valor absoluto, em janelas de 5 ms, passa 15 % da maior; recua-se 15 ms."""
    j = SR // 200
    env = [sum(map(abs, a[i:i + j])) / j for i in range(0, len(a) - j, j)]
    pico = max(env)
    k = next(i for i, e in enumerate(env) if e > pico * 0.15)
    return max(0.0, k * j / SR - 0.015)


def main():
    if not shutil.which("ffmpeg"):
        sys.exit("Falta o ffmpeg.")
    ficheiros = {int(f.name[0]): f for f in ORIGEM.glob("[1-6]-*.m4a")}
    if sorted(ficheiros) != [1, 2, 3, 4, 5, 6]:
        sys.exit(f"Faltam ordens em {ORIGEM}: há {sorted(ficheiros)}")
    medidas = {}
    for n, f in sorted(ficheiros.items()):
        a = amostras(f)
        t0 = inicio(a)
        trecho = a[int(t0 * SR):int((t0 + DURACAO[n]) * SR)]
        medidas[n] = (t0, max(map(abs, trecho)) / 32768)
    ganho = PICO_DB - 20 * math.log10(max(p for _, p in medidas.values()))
    DESTINO.mkdir(parents=True, exist_ok=True)
    for n, f in sorted(ficheiros.items()):
        t0, dur = medidas[n][0], DURACAO[n]
        filtros = f"volume={ganho:.2f}dB,afade=t=in:d=0.003,afade=t=out:st={dur - DESVANECER:.2f}:d={DESVANECER}"
        saida = DESTINO / f"{n}.mp3"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t0:.3f}", "-t", str(dur), "-i", str(f), "-ac", "1",
                        "-ar", str(SR), "-af", filtros, "-c:a", "libmp3lame", "-b:a", "128k", str(saida)], check=True)
        print(f"{n}.ª ordem: começa a {t0:.2f} s de {f.name}, {dur} s, ganho {ganho:+.1f} dB → {saida.relative_to(RAIZ)} "
              f"({saida.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
