"""Prepara o mapa que o site desenha: contorno da terra e grade de profundidade, em quilômetros.

O navegador usa a grade para calcular como as cristas viajam (mais devagar no raso) e por isso
elas aparecem dobrando nas pontas e nas enseadas.

Uso: python ferramentas/mapa.py   (grava site/dados/mapa.json)
"""
import base64
import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from alcance import larga, trecho  # noqa: E402
from terreno import PASSO, RAIZ, X0, X1, Y0, Y1, Terreno, xy  # noqa: E402

ZOOM = 3600.0  # meia largura do mapa de cada praia, em metros


def simplifica(p, tol):
    """Douglas-Peucker sem recursão."""
    p = np.asarray(p, float)
    fica = np.zeros(len(p), bool)
    fica[[0, -1]] = True
    pilha = [(0, len(p) - 1)]
    while pilha:
        a, b = pilha.pop()
        if b - a < 2:
            continue
        d = p[b] - p[a]
        q = p[a + 1:b] - p[a]
        n = math.hypot(*d)
        dist = np.abs(d[0] * q[:, 1] - d[1] * q[:, 0]) / n if n > 0 else np.hypot(*q.T)
        k = int(dist.argmax())
        if dist[k] > tol:
            fica[a + 1 + k] = True
            pilha += [(a, a + 1 + k), (a + 1 + k, b)]
    return p[fica]


def recorta(pol, x0, y0, x1, y1):
    """Sutherland-Hodgman: a parte do polígono dentro do retângulo."""
    for eixo, lim, maior in ((0, x0, True), (0, x1, False), (1, y0, True), (1, y1, False)):
        fora, n = [], len(pol)
        dentro = (lambda q: q[eixo] >= lim) if maior else (lambda q: q[eixo] <= lim)
        for i in range(n):
            a, b = pol[i - 1], pol[i]
            if dentro(a) != dentro(b):
                t = (lim - a[eixo]) / (b[eixo] - a[eixo])
                fora.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
            if dentro(b):
                fora.append(tuple(b))
        pol = fora
        if not pol:
            return []
    return pol


def km(pol, cx=0.0, cy=0.0, casas=2):
    return [v for x, y in pol for v in (round((x - cx) / 1000, casas), round((y - cy) / 1000, casas))]


def grade(ter, x0, y0, passo, nx, ny):
    """Profundidade em bytes (0 = terra, 1 a 255 = 0,2 m por passo), do sul para o norte."""
    xx, yy = np.meshgrid(x0 + (np.arange(nx) + 0.5) * passo, y0 + (np.arange(ny) + 0.5) * passo)
    h = ter.amostra(ter.fundo, xx, yy)
    t = ter.amostra(ter.terra.astype(np.float32), xx, yy) > 0.5
    b = np.where(t, 0, np.clip(np.round(h * 5), 1, 255)).astype(np.uint8)
    return {"x0": x0 / 1000, "y0": y0 / 1000, "passo": passo / 1000, "nx": nx, "ny": ny, "z": base64.b64encode(b.tobytes()).decode()}


if __name__ == "__main__":
    ter = Terreno()
    cfg = json.loads((RAIZ / "dados/praias.json").read_text(encoding="utf-8"))["praias"]
    longe = -120000.0
    lit = [tuple(p) for p in ter.litoral]
    terra = lit + [(lit[-1][0], 80000.0), (longe, 80000.0), (longe, -90000.0), (lit[0][0], -90000.0)]
    ilhas = [i for i in ter.ilhas]
    fora = {
        "credito": "Costa: © colaboradores do OpenStreetMap (ODbL). Fundo: GEBCO 2020.",
        "regiao": {"terra": [km(simplifica(terra, 45))] + [km(simplifica(i + i[:1], 20)) for i in ilhas if max(p[0] for p in i) - min(p[0] for p in i) > 90],
                   "fundo": grade(ter, X0, Y0, 500.0, int((X1 - X0) / 500), int((Y1 - Y0) / 500))},
        "praias": {},
    }
    for p in cfg:
        pts, olha = trecho(ter, p["id"])
        cx, cy = pts[len(pts) // 2]
        # a praia fica fora do centro, deixando mais mar à vista
        vx, vy = cx + 900 * math.sin(math.radians(olha)), cy + 900 * math.cos(math.radians(olha))
        m = ZOOM + 1200
        caixa = (vx - m, vy - m, vx + m, vy + m)
        n = int(2 * m / 80)
        fora["praias"][p["id"]] = {
            "x": round(cx / 1000, 3), "y": round(cy / 1000, 3), "vx": round(vx / 1000, 3), "vy": round(vy / 1000, 3), "meia": ZOOM / 1000, "olha": round(olha),
            "areia": km(simplifica(pts, 5), casas=3),
            "terra": [km(simplifica(q + q[:1], 9), casas=3) for q in [recorta(terra, *caixa)] + [recorta(i, *caixa) for i in ilhas] if len(q) > 2],
            "fundo": grade(ter, vx - m, vy - m, 80.0, n, n),
        }
        print(p["id"], "pontos de terra", sum(len(t) // 2 for t in fora["praias"][p["id"]]["terra"]), "grade", n)
    arq = RAIZ / "site/dados/mapa.json"
    arq.write_text(json.dumps(fora, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("regiao:", sum(len(t) // 2 for t in fora["regiao"]["terra"]), "pontos;", round(arq.stat().st_size / 1024), "KB")
