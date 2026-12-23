"""Quanto de cada swell chega a cada praia: traçado de raios sobre o fundo e a costa reais.

De vários pontos logo atrás da arrebentação saem raios para todas as direções, andando de
volta para o mar. Cada raio curva em direção à água rasa (refração) e morre se bater em
terra. Os que escapam até RAIO metros dizem de que direção em mar aberto vem a energia que
chega ali. Ao longo de um raio, energia por direção x c x cg se conserva; daí, para um swell
com espalhamento D em torno da direção do modelo,

    (altura que chega / altura que chegaria sem costa nem fundo)² = soma de D(dir. lá fora) · (c fora / c aqui)

O espalhamento já inclui ~12 graus de incerteza da direção do modelo, medida na boia ES-1.

Uso: python ferramentas/alcance.py   (lê dados/praias.json, grava dados/alcance.json)
"""
import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from surfcast.onda import velocidades  # noqa: E402
from terreno import PASSO, RAIZ, Terreno, latlon, xy  # noqa: E402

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


def trecho(ter: Terreno, praia: str, meio=0.6):
    """Pedaço central da linha d'água que encosta no polígono da praia, e a direção para onde ele olha."""
    pol = np.array(ter.praias[praia])
    lin = np.array(ter.litoral)
    a, b = lin[:-1], lin[1:]
    m = (a + b) / 2
    p, q = pol[:-1], pol[1:]
    d = q - p
    t = np.clip(((m[:, None] - p) * d).sum(-1) / np.maximum((d * d).sum(-1), 1e-9), 0, 1)
    dist = np.linalg.norm(m[:, None] - (p + t[..., None] * d), axis=-1).min(1)
    idx = np.where(dist < 25)[0]
    comp = np.linalg.norm(b[idx] - a[idx], axis=1)
    ac = np.cumsum(comp) / comp.sum()
    idx = idx[(ac > (1 - meio) / 2) & (ac < (1 + meio) / 2)]
    v = (b[idx] - a[idx]).sum(0)
    # no OSM a terra fica à esquerda de quem segue a costa; o mar, à direita
    olha = (math.degrees(math.atan2(v[0], v[1])) + 90) % 360
    comp = np.linalg.norm(b[idx] - a[idx], axis=1)
    ac = np.cumsum(comp)
    alvo = np.linspace(0.05, 0.95, 7) * ac[-1]
    pts = m[idx][np.searchsorted(ac, alvo)]
    return pts, olha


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


def raios(ter: Terreno, T: float, pts, guarda=False):
    """Devolve (direção lá fora, c fora / c aqui, escapou) para cada ponto e cada rumo de saída."""
    hs = np.linspace(0.2, 80, 400)
    cs = np.array([velocidades(T, h)[0] for h in hs])
    c = np.interp(ter.fundo, hs, cs)
    cy, cx = np.gradient(c, PASSO)
    beta = np.arange(0, 360, DBETA)
    n, k = len(pts), len(beta)
    x = np.repeat(pts[:, 0], k)
    y = np.repeat(pts[:, 1], k)
    x0, y0 = x.copy(), y.copy()
    ang = np.tile(np.radians(90 - beta), n)
    c0 = ter.amostra(c, x, y)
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
        bateu = ter.amostra(ter.terra.astype(np.float32), x[i], y[i]) > 0.5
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


if __name__ == "__main__":
    ter = Terreno()
    cfg = json.loads((RAIZ / "dados/praias.json").read_text(encoding="utf-8"))
    saida = {"periodos": PERIODOS, "direcoes": DIRECOES.tolist(), "raio_m": RAIO, "praias": {}}
    for p in cfg["praias"]:
        pts, olha = trecho(ter, p["id"])
        fora = larga(ter, pts, olha)
        tab = [[round(v, 3) for v in coluna(*raios(ter, T, fora), espalhamento(T))] for T in PERIODOS]
        centro = latlon(*pts[len(pts) // 2])
        px, py = xy(*p["ponto_modelo"])
        saida["praias"][p["id"]] = {
            "olha": round(olha), "lat": round(centro[0], 5), "lon": round(centro[1], 5),
            "prof_ponto": round(float(ter.amostra(ter.fundo, [px], [py])[0]), 1),
            "dist_ponto_km": round(math.hypot(px - pts[len(pts) // 2][0], py - pts[len(pts) // 2][1]) / 1000, 1),
            "tabela": tab,
        }
        print(f"{p['id']:12} olha {olha:4.0f}°  {len(fora)} pontos a {np.mean(np.hypot(*(fora - pts[:len(fora)]).T)):.0f} m da areia; ponto do modelo a {saida['praias'][p['id']]['dist_ponto_km']} km, {saida['praias'][p['id']]['prof_ponto']} m de fundo")
        for T, l in zip(PERIODOS, tab):
            print(f"   T={T:4}s " + " ".join(f"{int(d)}:{v:.2f}" for d, v in zip(DIRECOES, l) if v >= 0.05))
    (RAIZ / "dados/alcance.json").write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
