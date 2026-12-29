"""Pontos alternativos do MFWAM pra quando muda a origem da grade de 1/12°.

Rode depois de alcance.py. A tabela mantém o ponto de referência e a física
de cada praia. Só inclui alternativas próximas e de frente pra todas as
praias que usam o mesmo ponto, com a profundidade da carta de cada célula.
"""
import json
import math
from pathlib import Path

import numpy as np
from scipy.ndimage import map_coordinates

RAIZ = Path(__file__).resolve().parents[1]


def candidatos(ponto, praias, carta):
    lat, lon = ponto
    lat0, lon0, passo = carta["geo"]
    opcoes = []
    # Células centradas em múltiplos de 1/12°, em vez de no meio do intervalo.
    for i in range(-1, 3):
        for j in range(-1, 3):
            a, o = (math.floor(lat * 12) + i) / 12, (math.floor(lon * 12) + j) / 12
            dist = 111.195 * math.hypot(a - lat, (o - lon) * math.cos(math.radians(lat)))
            if dist > 15:
                continue
            h = -float(map_coordinates(carta["z"], [[(a-lat0)/passo], [(o-lon0)/passo]],
                                       order=1, mode="constant", cval=0)[0])
            if h <= 6:
                continue
            frente = []
            for p in praias:
                x = 111.195 * (o - p["lon"]) * math.cos(math.radians(p["lat"]))
                y = 111.195 * (a - p["lat"])
                angulo = abs((math.degrees(math.atan2(x, y)) - p["olha"] + 180) % 360 - 180)
                if not (3 < math.hypot(x, y) < 24 and angulo < 80):
                    break
                rumo = math.radians(p["olha"])
                frente.append(math.hypot(x - 5*math.sin(rumo), y - 5*math.cos(rumo)))
            else:
                # Desempata os centros equidistantes pela distância à frente das praias.
                opcoes.append((round(dist, 1), max(frente), [round(a, 4), round(o, 4), round(h, 1)]))
    return [p for _, _, p in sorted(opcoes)]


def principal():
    dados = RAIZ / "dados"
    with np.load(dados / "fundo.npz") as fundo:
        cartas = {uf: {"geo": fundo[uf + "_geo"], "z": fundo[uf + "_z"].astype(float)} for uf in ("es", "sp")}
    grupos = {}
    for p in json.loads((dados / "alcance.json").read_text(encoding="utf-8"))["praias"].values():
        grupos.setdefault(tuple(p["ponto"]), []).append(p)
    tabela = []
    for ponto, praias in sorted(grupos.items()):
        opcoes = candidatos(ponto, praias, cartas["sp" if ponto[0] < -22 else "es"])
        if not opcoes:
            raise ValueError(f"Sem alternativa no mar perto de {ponto}")
        tabela.append([list(ponto), opcoes])
    (dados / "grade_ondas.json").write_text(json.dumps(tabela, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    principal()
