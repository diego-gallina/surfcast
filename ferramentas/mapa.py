"""Prepara os mapas que o site desenha: contorno da terra e grade de profundidade, em quilômetros.

O navegador usa a grade para calcular como as cristas viajam (mais devagar no raso) e por isso
elas aparecem dobrando nas pontas e nas enseadas. Sai um arquivo por região, que o site só
carrega quando alguém abre aquela região.

Uso: python ferramentas/mapa.py   (grava site/dados/mapas/<região>.json)
"""
import base64
import json
import math
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from terreno import MLAT, RAIZ, Terreno  # noqa: E402

ZOOM = 3600.0  # meia largura do mapa de cada praia, em metros
FOLGA = {"oeste": 22e3, "leste": 46e3, "sul": 34e3, "norte": 16e3}  # em volta das praias da região
MAIS_LESTE = {"baixada": 90e3}  # lá a costa segue para leste, e a tela larga mostra até Ilhabela
VISTA = 120e3  # até onde a terra é desenhada, para telas largas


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


def contornos(ter: Terreno, x0, y0, x1, y1, tol, minimo):
    """Polígonos de terra dentro do retângulo, em metros a partir da origem do terreno."""
    fora = []
    for p in ter.linhas + ter.pedras:
        if p[:, 0].max() < x0 or p[:, 0].min() > x1 or p[:, 1].max() < y0 or p[:, 1].min() > y1 or np.ptp(p, axis=0).max() < minimo:
            continue
        if np.hypot(*(p[0] - p[-1])) > 1:
            # o continente é uma linha aberta com a terra à esquerda: fecha dando a volta por longe
            d = (p[-1] - p[0]) / np.hypot(*(p[-1] - p[0]))
            esq = np.array([-d[1], d[0]])
            a, b = p[0] - 3e5 * d, p[-1] + 3e5 * d
            p = np.vstack([a, p, b, b + 5e5 * esq, a + 5e5 * esq, a])
        q = recorta([tuple(v) for v in simplifica(p, tol)], x0, y0, x1, y1)
        if len(q) > 2:
            fora.append(q + q[:1])
    return fora


def grade(ter, x0, y0, passo, nx, ny, cx=0.0, cy=0.0):
    """Profundidade em bytes (0 = terra, 1 a 255 = 0,2 m por passo), do sul para o norte."""
    xx, yy = np.meshgrid(x0 + (np.arange(nx) + 0.5) * passo, y0 + (np.arange(ny) + 0.5) * passo)
    h = ter.amostra(ter.fundo, xx, yy)
    t = ter.amostra(ter.terra.astype(np.float32), xx, yy) > 0.5
    b = np.where(t, 0, np.clip(np.round(h * 5), 1, 255)).astype(np.uint8)
    return {"x0": round((x0 - cx) / 1000, 3), "y0": round((y0 - cy) / 1000, 3), "passo": passo / 1000, "nx": nx, "ny": ny, "z": base64.b64encode(b.tobytes()).decode()}


def da_praia(p: dict) -> dict:
    m = ZOOM + 1200
    ter = Terreno(*p["centro"], m + 2500, m + 2500, m + 2500, m + 2500)
    linha, olha, _ = ter.trecho(*p["centro"], p["trecho_m"])
    cx, cy = linha[20]
    # a praia fica fora do centro, deixando mais mar à vista
    vx, vy = cx + 900 * math.sin(math.radians(olha)), cy + 900 * math.cos(math.radians(olha))
    n = int(2 * m / 80)
    return {"olha": round(olha), "vx": round((vx - cx) / 1000, 3), "vy": round((vy - cy) / 1000, 3), "meia": ZOOM / 1000,
            "areia": km(simplifica(linha, 5), cx, cy, 3),
            "terra": [km(q, cx, cy, 3) for q in contornos(ter, vx - m, vy - m, vx + m, vy + m, 9, 0)],
            "fundo": grade(ter, vx - m, vy - m, 80.0, n, n, cx, cy)}


def da_regiao(tarefa) -> str:
    g, praias, alc = tarefa
    la, lo = [alc[p["id"]]["lat"] for p in praias], [alc[p["id"]]["lon"] for p in praias]
    lat, lon = (min(la) + max(la)) / 2, (min(lo) + max(lo)) / 2
    meio_y, meio_x = (max(la) - min(la)) / 2 * MLAT, (max(lo) - min(lo)) / 2 * MLAT * math.cos(math.radians(lat))
    ter = Terreno(lat, lon, meio_x + FOLGA["oeste"], meio_x + MAIS_LESTE.get(g["id"], FOLGA["leste"]), meio_y + FOLGA["sul"], meio_y + FOLGA["norte"], passo=100)
    fora = {"credito": "Costa: © colaboradores do OpenStreetMap (ODbL). Fundo: GEBCO 2020.",
            "terra": [km(q) for q in contornos(ter, -VISTA, -VISTA, VISTA, VISTA, 55, 110)],
            "fundo": grade(ter, ter.x0, ter.y0, 500.0, int((ter.x1 - ter.x0) / 500), int((ter.y1 - ter.y0) / 500)), "praias": {}}
    for p in praias:
        x, y = ter.xy(alc[p["id"]]["lat"], alc[p["id"]]["lon"])
        fora["praias"][p["id"]] = {"x": round(x / 1000, 3), "y": round(y / 1000, 3), **da_praia(p)}
    arq = RAIZ / f"site/dados/mapas/{g['id']}.json"
    arq.parent.mkdir(parents=True, exist_ok=True)
    arq.write_text(json.dumps(fora, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return f"{g['nome']:22} {len(praias)} praias, {sum(len(t) // 2 for t in fora['terra']):5} pontos de costa, grade {fora['fundo']['nx']}x{fora['fundo']['ny']}, {arq.stat().st_size / 1024:.0f} KB"


if __name__ == "__main__":
    cfg = json.loads((RAIZ / "dados/praias.json").read_text(encoding="utf-8"))
    alc = json.loads((RAIZ / "dados/alcance.json").read_text(encoding="utf-8"))["praias"]
    with Pool() as pool:
        for linha in pool.imap(da_regiao, [(g, [p for p in cfg["praias"] if p["regiao"] == g["id"]], alc) for g in cfg["regioes"]]):
            print(linha)
