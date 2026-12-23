"""Baixa e monta a profundidade do mar junto à costa: dados/fundo.npz.

Perto da costa vale o GEBCO 2020, lido do OpenTopoData no ritmo que ele pede (1 pedido por segundo,
100 pontos cada, 1.000 pedidos por dia): célula cheia até 9 km da costa, uma em cada duas até 22 km.
Mais para fora entra a síntese GMRT, que cobre tudo num pedido só mas erra no raso: contra quatro
profundidades medidas em Ubu, Aracruz e Linhares, o GEBCO erra 1 a 3 m e o GMRT, até 6 m.

Uso: python ferramentas/fundo.py es   (ou sp; leva alguns minutos e continua de onde parou)
"""
import json
import math
import os
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
from scipy.interpolate import griddata
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

RAIZ = Path(__file__).resolve().parent.parent
CELULA = 1 / 240
AREAS = {"es": (-21.45, -18.25, -41.05, -39.35), "sp": (-24.45, -23.70, -46.80, -45.85)}
AGENTE = {"User-Agent": os.environ.get("SURFCAST_AGENTE", "surfcast/1.0")}


def gmrt(s, n, o, l):
    u = f"https://www.gmrt.org/services/GridServer?minlongitude={o - .06}&maxlongitude={l + .06}&minlatitude={s - .06}&maxlatitude={n + .06}&format=esriascii&layer=topo&mresolution=400"
    linhas = urllib.request.urlopen(urllib.request.Request(u, headers=AGENTE), timeout=120).read().decode().split("\n")
    h = {k: float(v) for k, v in (x.split() for x in linhas[:6])}
    z = np.array([float(v) for x in linhas[6:] for v in x.split()]).reshape(int(h["nrows"]), int(h["ncols"]))[::-1]
    return lambda la, lo: map_coordinates(z, [(la - h["yllcorner"]) / h["cellsize"] - .5, (lo - h["xllcorner"]) / h["cellsize"] - .5], order=1, mode="nearest")


def gebco(pontos, arquivo: Path):
    z = json.loads(arquivo.read_text()) if arquivo.exists() else []
    while len(z) < len(pontos):
        t = time.time()
        corpo = json.dumps({"locations": "|".join(f"{a:.6f},{o:.6f}" for a, o in pontos[len(z):len(z) + 100]), "interpolation": "nearest"}).encode()
        for k in range(6):
            try:
                r = json.load(urllib.request.urlopen(urllib.request.Request("https://api.opentopodata.org/v1/gebco2020", data=corpo, headers={**AGENTE, "Content-Type": "application/json"}), timeout=40))
                break
            except (OSError, ValueError) as e:
                print("  de novo:", e, flush=True)
                time.sleep(4 * (k + 1))
        else:
            arquivo.write_text(json.dumps(z))
            sys.exit(f"parei em {len(z)} de {len(pontos)}; rode de novo para continuar")
        z += [x["elevation"] for x in r["results"]]
        if len(z) % 2000 < 100:
            arquivo.write_text(json.dumps(z))
            print(f"  {len(z)} de {len(pontos)}", flush=True)
        time.sleep(max(0, 1.08 - (time.time() - t)))
    arquivo.write_text(json.dumps(z))
    return z


def monta(area: str, pontos_prontos=None):
    s, n, o, l = AREAS[area]
    kx = math.cos(math.radians((s + n) / 2))
    costa = []
    for linha in json.loads((RAIZ / "dados/litoral.json").read_text(encoding="utf-8"))["linhas"]:
        for (a, b), (c, d) in zip(linha, linha[1:]):
            if s - .2 < a < n + .2 and o - .2 < b < l + .2:
                k = max(1, int(math.dist((a, b), (c, d)) / .003))
                costa += [(a + (c - a) * i / k, b + (d - b) * i / k) for i in range(k)]
    arvore = cKDTree(np.array(costa) * [111.195, 111.195 * kx])
    la = -90 + (np.arange(math.floor((s + 90) / CELULA), math.ceil((n + 90) / CELULA)) + .5) * CELULA
    lo = -180 + (np.arange(math.floor((o + 180) / CELULA), math.ceil((l + 180) / CELULA)) + .5) * CELULA
    LA, LO = np.meshgrid(la, lo, indexing="ij")
    dist = arvore.query(np.c_[LA.ravel() * 111.195, LO.ravel() * 111.195 * kx])[0].reshape(LA.shape)
    fora = gmrt(s, n, o, l)(LA, LO)
    I, J = np.indices(LA.shape)
    quer = (fora < 4) & ((dist < 9) | ((dist < 22) & (I % 2 == 0) & (J % 2 == 0)))
    idx = np.argwhere(quer)
    print(area, LA.shape, "células do GEBCO:", len(idx), "=", math.ceil(len(idx) / 100), "pedidos", flush=True)
    z = pontos_prontos(idx, la, lo) if pontos_prontos else gebco([(la[i], lo[j]) for i, j in idx], RAIZ / f"dados/.gebco_{area}.json")
    perto = (dist < 22) & (fora < 4)
    cheio = np.where(perto, griddata(idx, z, (I, J), method="linear"), np.nan)
    peso = np.clip((22 - dist) / 4, 0, 1)
    final = np.where(np.isnan(cheio), fora, cheio * peso + fora * (1 - peso))
    return np.round(final).clip(-3000, 3000).astype(np.int16), np.array([la[0], lo[0], CELULA])


def grava(novas: dict):
    arq = RAIZ / "dados/fundo.npz"
    tudo = dict(np.load(arq)) if arq.exists() else {}
    for area, (z, geo) in novas.items():
        tudo[f"{area}_z"], tudo[f"{area}_geo"] = z, geo
    np.savez_compressed(arq, **tudo)
    print("gravado:", {k: v.shape for k, v in tudo.items()}, round(arq.stat().st_size / 1024), "KB")


if __name__ == "__main__":
    grava({sys.argv[1]: monta(sys.argv[1])})
