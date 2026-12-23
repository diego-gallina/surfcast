"""Quanto de cada swell chega a cada praia: traçado de raios sobre o fundo e a costa reais.

De vários pontos logo atrás da arrebentação saem raios para todas as direções, andando de
volta para o mar. Cada raio curva em direção à água rasa (refração) e morre se bater em
terra. Os que escapam até RAIO metros dizem de que direção em mar aberto vem a energia que
chega ali. Ao longo de um raio, energia por direção x c x cg se conserva; daí, para um swell
com espalhamento D em torno da direção do modelo,

    (altura que chega / altura que chegaria sem costa nem fundo)² = soma de D(dir. lá fora) · (c fora / c aqui)

O espalhamento já inclui ~12 graus de incerteza da direção do modelo, medida na boia ES-1.

Também escolhe, para cada praia, o ponto do modelo de ondas: o mais próximo de um ponto 5 km à
frente da areia que tenha água no modelo. Dá para fixar outro com "ponto_modelo" em praias.json.

Uso: python ferramentas/alcance.py   (lê dados/praias.json, grava dados/alcance.json)
"""
import json
import math
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from surfcast.fontes import MARINHA, busca  # noqa: E402
from surfcast.onda import velocidades  # noqa: E402
from terreno import RAIZ, Terreno  # noqa: E402

PERIODOS = [5, 6.5, 8, 10, 12, 14, 17]
DIRECOES = np.arange(0, 360, 10)
RAIO = 10000.0
PROF_SAIDA = 2.5
MAIS_LONGE = 300.0  # nas enseadas rasas, para não sair do abrigo que se quer medir
DS = 40.0
DBETA = 1.0


def espalhamento(Tp: float) -> float:
    """Desvio padrão (graus) da direção: a do próprio mar mais a incerteza do modelo."""
    proprio = np.interp(Tp, [5, 7, 10, 14, 17], [30, 25, 17, 11, 9])
    return math.hypot(proprio, 12)


def larga(ter: Terreno, pts, olha):
    """Anda da areia para fora até ter água para a onda ainda não ter quebrado (ou até MAIS_LONGE)."""
    ex, ey = math.sin(math.radians(olha)), math.cos(math.radians(olha))
    fora = []
    for x, y in pts:
        melhor = None
        for d in np.arange(50, MAIS_LONGE + 1, 25):
            px, py = x + d * ex, y + d * ey
            h = ter.amostra(ter.fundo, [px], [py])[0]
            if melhor is None or h > melhor[0]:
                melhor = (h, px, py)
            if h >= PROF_SAIDA:
                break
        fora.append(melhor[1:])
    return np.array(fora)


def raios(ter, T: float, pts, guarda=False):
    """Devolve (direção lá fora, c fora / c aqui, escapou) para cada ponto e cada rumo de saída."""
    hs = np.linspace(0.2, 80, 400)
    cs = np.array([velocidades(T, h)[0] for h in hs])
    c = np.interp(ter.fundo, hs, cs)
    cy, cx = np.gradient(c, ter.passo)
    beta = np.arange(0, 360, DBETA)
    n, k = len(pts), len(beta)
    x = np.repeat(pts[:, 0], k)
    y = np.repeat(pts[:, 1], k)
    x0, y0 = x.copy(), y.copy()
    ang = np.tile(np.radians(90 - beta), n)
    c0 = ter.amostra(c, x, y)
    terra = ter.terra.astype(np.float32)
    vivo = np.ones(n * k, bool)
    escapou = np.zeros(n * k, bool)
    cf = np.zeros(n * k)
    trilha = [(x.copy(), y.copy())] if guarda else None

    def giro(x, y, a):
        return (np.sin(a) * ter.amostra(cx, x, y) - np.cos(a) * ter.amostra(cy, x, y)) / ter.amostra(c, x, y)

    for _ in range(int(3 * RAIO / DS)):
        i = np.where(vivo)[0]
        if not len(i):
            break
        g1 = giro(x[i], y[i], ang[i])
        am = ang[i] + g1 * DS / 2
        xm, ym = x[i] + np.cos(ang[i]) * DS / 2, y[i] + np.sin(ang[i]) * DS / 2
        g2 = giro(xm, ym, am)
        x[i] += np.cos(am) * DS
        y[i] += np.sin(am) * DS
        ang[i] += g2 * DS
        bateu = ter.amostra(terra, x[i], y[i]) > 0.5
        longe = np.hypot(x[i] - x0[i], y[i] - y0[i]) >= RAIO
        saiu = i[longe & ~bateu]
        escapou[saiu] = True
        cf[saiu] = ter.amostra(c, x[saiu], y[saiu])
        vivo[i[bateu | longe]] = False
        if guarda:
            trilha.append((x.copy(), y.copy()))
    fora = (90 - np.degrees(ang)) % 360
    r = fora.reshape(n, k), (cf / c0).reshape(n, k), escapou.reshape(n, k)
    return (*r, beta, trilha) if guarda else r


def coluna(fora, razao, escapou, sigma):
    """Altura que chega (0 a ~1) para swell de cada direção."""
    r = []
    for d0 in DIRECOES:
        dif = (fora - d0 + 180) % 360 - 180
        D = np.exp(-0.5 * (dif / sigma) ** 2) / (sigma * math.sqrt(2 * math.pi))
        r.append(math.sqrt((D * razao * escapou * DBETA).sum(1).mean()))
    return r


def praia(p: dict) -> dict:
    m = RAIO + 3500
    ter = Terreno(*p["centro"], m, m, m, m)
    linha, olha, dist = ter.trecho(*p["centro"], p["trecho_m"])
    pts = linha[np.linspace(2, 38, 7).round().astype(int)]
    fora = larga(ter, pts, olha)
    tab = [[round(v, 3) for v in coluna(*raios(ter, T, fora), espalhamento(T))] for T in PERIODOS]
    lat, lon = ter.latlon(*linha[20])
    # candidatos a ponto do modelo (grade de 1/12 de grau), com a profundidade em cada um
    frente = linha[20] + 5000 * np.array([math.sin(math.radians(olha)), math.cos(math.radians(olha))])
    cand = []
    for i in range(-4, 5):
        for j in range(-4, 5):
            a, o = (math.floor(lat * 12) + i + .5) / 12, (math.floor(lon * 12) + j + .5) / 12
            q = np.array(ter.xy(a, o))
            v = q - linha[20]
            d = math.hypot(*v)
            desvio = abs((math.degrees(math.atan2(*v)) - olha + 180) % 360 - 180)
            if 3000 < d < 24000 and desvio < 80:
                h = ter.carta(a, o)
                if h > 6:
                    cand.append((math.hypot(*(q - frente)), round(a, 4), round(o, 4), round(h, 1), round(d / 1000, 1)))
    return {"id": p["id"], "olha": round(olha), "lat": round(lat, 5), "lon": round(lon, 5), "longe": round(float(dist)), "tabela": tab, "cand": sorted(cand)}


def principal():
    cfg = json.loads((RAIZ / "dados/praias.json").read_text(encoding="utf-8"))["praias"]
    with Pool() as pool:
        res = pool.map(praia, cfg, chunksize=1)
    pontos = sorted({c[1:3] for r in res for c in r["cand"]})
    molhado = set()
    for k in range(0, len(pontos), 80):
        lote = pontos[k:k + 80]
        r = busca(MARINHA, {"latitude": ",".join(f"{a:.4f}" for a, _ in lote), "longitude": ",".join(f"{o:.4f}" for _, o in lote), "hourly": "wave_height", "models": "meteofrance_wave", "forecast_days": 1, "cell_selection": "nearest"})
        molhado |= {q for q, d in zip(lote, r) if sum(v is not None for v in d["hourly"]["wave_height"]) > 12}
    saida = {"periodos": PERIODOS, "direcoes": DIRECOES.tolist(), "raio_m": RAIO, "praias": {}}
    for p, r in zip(cfg, res):
        fixo = p.get("ponto_modelo")
        c = next((c for c in r["cand"] if (fixo and abs(c[1] - fixo[0]) + abs(c[2] - fixo[1]) < .002) or (not fixo and c[1:3] in molhado)), None)
        if not c:
            raise SystemExit(f"{p['nome']}: nenhum ponto do modelo com água por perto; candidatos {r['cand'][:4]}")
        saida["praias"][p["id"]] = {"olha": r["olha"], "lat": r["lat"], "lon": r["lon"], "ponto": list(c[1:3]), "prof_ponto": c[3], "dist_ponto_km": c[4], "tabela": r["tabela"]}
        t = r["tabela"][2]
        print(f"{p['nome']:20} olha {r['olha']:3}°  ponto a {c[4]:4} km, {c[3]:4} m  | 8 s vindo de NE {t[4]:.2f} L {t[9]:.2f} SE {t[13]:.2f} S {t[18]:.2f} SO {t[22]:.2f}")
    (RAIZ / "dados/alcance.json").write_text(json.dumps(saida, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    principal()
