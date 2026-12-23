"""Prepara o que o site desenha por cima do mapa: grades de profundidade e a linha da costa.

O navegador usa as grades para calcular como as cristas viajam (mais devagar no raso) e por isso
elas aparecem dobrando nas pontas e nas enseadas. Saem em site/dados/mapa/:

    regioes.json    grade de 500 m de cada região, para o mapa navegável
    costa.json      terra do ES e de SP em GeoJSON, que cobre a sobra das cristas junto à areia
    <praia>.json    grade de 80 m e contorno de cada praia, carregados só quando ela é aberta

Uso: python ferramentas/mapa.py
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
FOLGA = {"oeste": 22e3, "leste": 60e3, "sul": 34e3, "norte": 34e3}  # em volta das praias da região
MAIS_LESTE = {"baixada": 90e3}  # lá a costa segue para leste, e a tela larga mostra até Ilhabela
DENTRO = 0.55  # graus de terra firme que a costa cobre para dentro
SAIDA = RAIZ / "site/dados/mapa"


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


def grava(nome: str, dados) -> int:
    SAIDA.mkdir(parents=True, exist_ok=True)
    arq = SAIDA / f"{nome}.json"
    arq.write_text(json.dumps(dados, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return arq.stat().st_size


def da_praia(p: dict) -> str:
    m = ZOOM + 1200
    ter = Terreno(*p["centro"], m + 2500, m + 2500, m + 2500, m + 2500)
    linha, olha, _ = ter.trecho(*p["centro"], p["trecho_m"])
    cx, cy = linha[20]
    # a praia fica fora do centro, deixando mais mar à vista
    vx, vy = cx + 900 * math.sin(math.radians(olha)), cy + 900 * math.cos(math.radians(olha))
    n = int(2 * m / 80)
    t = grava(p["id"], {
        "origem": [round(v, 6) for v in ter.latlon(cx, cy)], "vx": round((vx - cx) / 1000, 3), "vy": round((vy - cy) / 1000, 3), "meia": ZOOM / 1000,
        "areia": km(simplifica(linha, 5), cx, cy, 3),
        "terra": [km(q, cx, cy, 3) for q in contornos(ter, vx - m, vy - m, vx + m, vy + m, 9, 0)],
        "fundo": grade(ter, vx - m, vy - m, 80.0, n, n, cx, cy)})
    return f"  {p['nome']:20} olha {round(olha):3}°, {t / 1024:.0f} KB"


def da_regiao(tarefa) -> tuple[str, dict]:
    g, onde = tarefa
    la, lo = [a for a, _ in onde], [o for _, o in onde]
    lat, lon = (min(la) + max(la)) / 2, (min(lo) + max(lo)) / 2
    meio_y, meio_x = (max(la) - min(la)) / 2 * MLAT, (max(lo) - min(lo)) / 2 * MLAT * math.cos(math.radians(lat))
    ter = Terreno(lat, lon, meio_x + FOLGA["oeste"], meio_x + MAIS_LESTE.get(g["id"], FOLGA["leste"]), meio_y + FOLGA["sul"], meio_y + FOLGA["norte"], passo=100)
    return g["id"], {"origem": [round(lat, 6), round(lon, 6)], "fundo": grade(ter, ter.x0, ter.y0, 500.0, int((ter.x1 - ter.x0) / 500), int((ter.y1 - ter.y0) / 500))}


def costa(tol=12.0) -> dict:
    """Terra firme e ilhas em GeoJSON. O continente é uma faixa: a costa e, para dentro, terra lisa."""
    lit = json.loads((RAIZ / "dados/litoral.json").read_text(encoding="utf-8"))
    pedacos, abertas = [], []
    for linha in lit["linhas"] + lit["pedras"]:
        p = np.array(linha, float)
        k = math.cos(math.radians(p[:, 0].mean())) * MLAT
        q = simplifica(np.c_[p[:, 1] * k, p[:, 0] * MLAT], tol)
        anel = [[round(x / k, 5), round(y / MLAT, 5)] for x, y in q]
        if np.hypot(*(q[0] - q[-1])) > 1:
            d = (q[-1] - q[0]) / np.hypot(*(q[-1] - q[0]))
            esq = np.array([-d[1], d[0]]) * DENTRO  # a terra fica à esquerda da linha
            abertas.append(len(pedacos))
            anel += [[round(anel[-1][0] + esq[0], 5), round(anel[-1][1] + esq[1], 5)], [round(anel[0][0] + esq[0], 5), round(anel[0][1] + esq[1], 5)]]
        if anel[0] != anel[-1]:
            anel.append(anel[0])
        if len(anel) > 3:
            pedacos.append([anel])
    # nas linhas abertas, os 3 últimos pontos são só o fechamento por dentro da terra: não são costa
    return {"type": "Feature", "properties": {"abertas": abertas}, "geometry": {"type": "MultiPolygon", "coordinates": pedacos}}


if __name__ == "__main__":
    cfg = json.loads((RAIZ / "dados/praias.json").read_text(encoding="utf-8"))
    alc = json.loads((RAIZ / "dados/alcance.json").read_text(encoding="utf-8"))["praias"]
    with Pool() as pool:
        praias = pool.map_async(da_praia, cfg["praias"], chunksize=2)
        regioes = dict(pool.map(da_regiao, [(g, [(alc[p["id"]]["lat"], alc[p["id"]]["lon"]) for p in cfg["praias"] if p["regiao"] == g["id"]]) for g in cfg["regioes"]]))
        print("\n".join(praias.get()))
    # onde termina a crista de uma região e começa a da vizinha: no meio do caminho entre as praias
    es = [g["id"] for g in cfg["regioes"] if g["uf"] == "ES"]
    lat = {g: [alc[p["id"]]["lat"] for p in cfg["praias"] if p["regiao"] == g] for g in es}
    for cima, baixo in zip(es, es[1:]):
        regioes[cima]["sul"] = regioes[baixo]["norte"] = round((min(lat[cima]) + max(lat[baixo])) / 2, 4)
    c = costa()
    print(f"regiões: {grava('regioes', regioes) / 1024:.0f} KB; costa: {grava('costa', c) / 1024:.0f} KB, {sum(len(p[0]) for p in c['geometry']['coordinates'])} pontos")
