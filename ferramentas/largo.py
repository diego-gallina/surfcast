"""Prepara o mar aberto do mapa: profundidade, até onde desenhar e quais pontos do modelo buscar.

Perto das praias o site usa as grades de cada região (mapa.py). Daí pra fora, uma grade só cobre
todo o mar que o mapa alcança, do sul da Bahia ao Paraná, com células de uns 9 km.

    site/dados/mapa/largo.json   profundidade (GMRT) e a máscara de onde há mar pra desenhar
    dados/largo.json             pontos do MFWAM, a cada 1,25 grau, buscados todo dia por gerar.py

A máscara vai até a areia no ES e na Baixada, onde o site tem a costa detalhada pra cobrir a sobra.
Nas outras costas ela some uns 20 km antes, pra onda não passar por cima da terra.

Uso: python ferramentas/largo.py
"""
import base64
import json
import math
import os
import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
from surfcast.fontes import MARINHA, busca  # noqa: E402

OESTE, SUL, LESTE, NORTE = -51.0, -28.0, -36.0, -15.5
KM = 111.195
PASSO = 9.0  # km
FINO = 0.02  # graus, só pra medir distância da costa
FUNDURA = 4500.0
AGENTE = {"User-Agent": os.environ.get("SURFCAST_AGENTE", "surfcast/1.0")}


def nossa(lat, lon):
    """Trechos em que o site tem a costa detalhada (dados/litoral.json)."""
    return ((lat > -21.45) & (lat < -18.2) & (lon > -42)) | ((lon > -47.45) & (lon < -44.85) & (lat < -23.2))


def suave(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def fundo():
    u = f"https://www.gmrt.org/services/GridServer?minlongitude={OESTE - .2}&maxlongitude={LESTE + .2}&minlatitude={SUL - .2}&maxlatitude={NORTE + .2}&format=esriascii&layer=topo&mresolution=4000"
    linhas = urllib.request.urlopen(urllib.request.Request(u, headers=AGENTE), timeout=120).read().decode().split("\n")
    h = {k: float(v) for k, v in (x.split() for x in linhas[:6])}
    z = np.array([float(v) for x in linhas[6:] for v in x.split()]).reshape(int(h["nrows"]), int(h["ncols"]))[::-1]
    return lambda la, lo: ndimage.map_coordinates(ndimage.gaussian_filter(np.nan_to_num(z), 1.0), [(la - h["yllcorner"]) / h["cellsize"] - .5, (lo - h["xllcorner"]) / h["cellsize"] - .5], order=1, mode="nearest")


def principal():
    lat0, lon0 = (SUL + NORTE) / 2, (OESTE + LESTE) / 2
    kx = KM * math.cos(math.radians(lat0))
    nx, ny = int((LESTE - OESTE) * kx / PASSO), int((NORTE - SUL) * KM / PASSO)
    x0, y0 = -nx * PASSO / 2, -ny * PASSO / 2
    X, Y = np.meshgrid(x0 + (np.arange(nx) + .5) * PASSO, y0 + (np.arange(ny) + .5) * PASSO)
    LA, LO = lat0 + Y / KM, lon0 + X / kx
    prof = np.maximum(0, -fundo()(LA, LO))

    # terra em resolução fina, distância até ela e de quem é a costa mais próxima
    fx, fy = int((LESTE - OESTE) / FINO), int((NORTE - SUL) / FINO)
    im = Image.new("L", (fx, fy), 0)
    for pol in json.loads((RAIZ / "site/dados/mapa/longe.json").read_text())["geometry"]["coordinates"]:
        ImageDraw.Draw(im).polygon([((o - OESTE) / FINO, (a - SUL) / FINO) for o, a in pol[0]], fill=1)
    terra = np.array(im, bool)
    esc = (FINO * KM, FINO * kx)
    longe, (i, j) = ndimage.distance_transform_edt(~terra, sampling=esc, return_indices=True)
    dentro, (p, q) = ndimage.distance_transform_edt(terra, sampling=esc, return_indices=True)
    sou = lambda a, b: nossa(SUL + (a + .5) * FINO, OESTE + (b + .5) * FINO)  # noqa: E731
    fina = np.where(terra, np.where(sou(p, q), 1 - suave(30, 40, dentro), 0), np.where(sou(i, j), 1, suave(12, 28, longe)))
    mascara = np.clip(ndimage.map_coordinates(ndimage.gaussian_filter(fina, (PASSO / esc[0] / 3, PASSO / esc[1] / 3)), [(LA - SUL) / FINO - .5, (LO - OESTE) / FINO - .5], order=1, mode="nearest"), 0, 1)

    b64 = lambda a: base64.b64encode(a.astype(np.uint8).tobytes()).decode()  # noqa: E731
    saida = {"credito": "Fundo: GMRT 4.x (Ryan e outros, 2009), CC BY 4.0.", "origem": [lat0, lon0], "fundura": FUNDURA, "grade": {"x0": round(x0, 3), "y0": round(y0, 3), "passo": PASSO, "nx": nx, "ny": ny},
             "z": b64(np.round(255 * np.sqrt(np.clip(prof / FUNDURA, 0, 1)))), "mascara": b64(np.round(255 * mascara))}
    (RAIZ / "site/dados/mapa/largo.json").write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

    # pontos do modelo: um a cada 1,25 grau no mar, mais os que as praias já usam
    grade = lambda v: round((math.floor(v * 12) + .5) / 12, 4)  # noqa: E731
    dist = lambda a, o: longe[min(fy - 1, max(0, int((a - SUL) / FINO))), min(fx - 1, max(0, int((o - OESTE) / FINO)))]  # noqa: E731
    cand = [(grade(a), grade(o)) for a in np.arange(SUL + .6, NORTE, 1.25) for o in np.arange(OESTE + .6, LESTE, 1.25) if dist(a, o) > 25]
    r = busca(MARINHA, {"latitude": ",".join(f"{a:.4f}" for a, _ in cand), "longitude": ",".join(f"{o:.4f}" for _, o in cand), "hourly": "wave_direction", "models": "meteofrance_wave", "forecast_days": 1, "cell_selection": "nearest"})
    molhado = [c for c, d in zip(cand, r) if sum(v is not None for v in d["hourly"]["wave_direction"]) > 12]
    praias = sorted({tuple(p["ponto"]) for p in json.loads((RAIZ / "dados/alcance.json").read_text())["praias"].values()})
    (RAIZ / "dados/largo.json").write_text(json.dumps([list(c) for c in molhado + praias[::2]]) + "\n", encoding="utf-8")
    print(f"grade {nx}x{ny}, {(RAIZ / 'site/dados/mapa/largo.json').stat().st_size / 1024:.0f} KB; {len(molhado)} pontos de mar aberto + {len(praias[::2])} de praia; fundo até {prof.max():.0f} m")
    return prof, mascara


if __name__ == "__main__":
    principal()
