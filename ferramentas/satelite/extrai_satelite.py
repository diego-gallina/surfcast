"""Recorta a altura significativa observada pelos altímetros da NOAA CoastWatch.

Da raiz do projeto, com h5py, numpy e scipy instalados:
python ferramentas/satelite/extrai_satelite.py --pasta /tmp/ondas-sat --baixar

Lê só os dias de passagens.txt. Sem --baixar, usa os NetCDF já existentes.
Fonte: NOAA/NESDIS, https://coastwatch.noaa.gov/cwn/products/along-track-significant-wave-height-wind-speed-and-sea-level-anomaly-multiple-altimeters.html
Costa: © colaboradores do OpenStreetMap, ODbL 1.0, dados/litoral.json.
"""
from __future__ import annotations

import argparse
import csv
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json
import re
import time
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import h5py
import numpy as np
from scipy.spatial import cKDTree

AQUI = Path(__file__).resolve().parent
BASE = "https://coastwatch.noaa.gov/data/pub0010/lsa/johnk/coastwatch/"
ORIGEM = datetime(1985, 1, 1, tzinfo=timezone.utc)
RAIO_KM = 6371.0088


def vetor(coordenadas):
    """Latitude e longitude em graus para vetores na esfera unitária."""
    a, b = np.radians(np.asarray(coordenadas)).T
    return np.column_stack((np.cos(a) * np.cos(b), np.cos(a) * np.sin(b), np.sin(a)))


def distancias(pontos, linhas):
    """Distância esférica mínima até os segmentos da linha costeira, incluindo os vértices."""
    inicio = np.vstack([vetor(l[:-1]) for l in linhas])
    fim = np.vstack([vetor(l[1:]) for l in linhas])
    bom = np.linalg.norm(fim - inicio, axis=1) > 1e-12
    inicio, fim = inicio[bom], fim[bom]
    plano = np.cross(inicio, fim)
    plano /= np.linalg.norm(plano, axis=1)[:, None]
    tangente_i, tangente_f = np.cross(plano, inicio), np.cross(plano, fim)
    xy = vetor(pontos)

    # O segmento mais próximo não pode ter o centro da corda mais longe que
    # a distância ao vértice mais próximo somada à maior meia-corda da base.
    viz = cKDTree((inicio + fim) / 2)
    limite = cKDTree(np.vstack([inicio, fim])).query(xy)[0]
    margem = np.linalg.norm(inicio - fim, axis=1).max() / 2 + 1e-9
    ids = viz.query_ball_point(xy, limite + margem)
    valores = []
    for p, d, candidatos in zip(xy, limite, ids):
        ii = np.asarray(candidatos, dtype=int)
        meio = (tangente_i[ii] @ p >= 0) & (tangente_f[ii] @ p <= 0)
        arco = 2 * np.arcsin(d / 2)
        if np.any(meio):
            arco = min(arco, np.arcsin(np.abs(plano[ii[meio]] @ p).min()))
        valores.append(arco * RAIO_KM)
    return np.array(valores)


def valores(d):
    """Decodifica o número armazenado só depois de remover valores ausentes."""
    x = d[:].astype(float)
    if "_FillValue" in d.attrs:
        x[x == np.ravel(d.attrs["_FillValue"])[0]] = np.nan
    escala = float(np.ravel(d.attrs.get("scale_factor", 1))[0])
    origem = float(np.ravel(d.attrs.get("add_offset", 0))[0])
    return x * escala + origem


def passa(n):
    with h5py.File(n) as h:
        if (h["swh"].attrs["standard_name"].decode() != "sea_surface_wave_significant_height"
                or h["swh"].attrs["units"].decode() != "m"
                or h["time"].attrs["units"].decode() != "seconds since 1985-01-01 00:00:00 UTC"):
            raise ValueError(f"Metadados inesperados em {n}")
        t, a, o, s = (valores(h[k]) for k in ("time", "lat", "lon", "swh"))
        o = (o + 180) % 360 - 180
        es = (a >= -21.5) & (a <= -18.25) & (o >= -41.2) & (o <= -38.9)
        sp = (a >= -24.9) & (a <= -23.6) & (o >= -47) & (o <= -45.4)
        for i in np.nonzero((es | sp) & (s > 0) & (s < 15) & np.isfinite(t))[0]:
            dt = ORIGEM + timedelta(seconds=t[i])
            if dt.strftime("%Y%m%d") != n.stem[-8:]:
                raise ValueError(f"Data divergente em {n}")
            yield ("ES" if es[i] else "SP", n.name[:2], dt.isoformat(timespec="milliseconds"),
                   round(a[i], 6), round(o[i], 6), round(s[i], 3), n.name)


def baixa(n):
    url = BASE + n.name[:2] + "/" + n.name
    pedido = Request(url, headers={"User-Agent": "DaPraCair/1.0 (https://surf.dgo.fi/)"})
    for tentativa in range(3):
        try:
            with urlopen(pedido, timeout=45) as r:
                b = r.read(5_000_000)
            if not b.startswith(b"\x89HDF") or len(b) == 5_000_000:
                raise ValueError(f"Formato inesperado em {url}")
            temp = n.with_suffix(".parcial")
            temp.write_bytes(b)
            with h5py.File(temp) as h:
                if "swh" not in h:
                    raise ValueError(f"Arquivo sem altura de onda em {url}")
            temp.replace(n)
            return
        except (OSError, HTTPException, ValueError) as erro:
            if tentativa == 2 or (isinstance(erro, HTTPError) and erro.code < 500):
                raise
            time.sleep(5 * (2 ** tentativa))


def gera(pasta, baixar=False):
    litoral = AQUI.parents[1] / "dados" / "litoral.json"
    linhas = json.loads(litoral.read_text(encoding="utf8"))["linhas"]
    nomes = sorted(set((AQUI / "passagens.txt").read_text(encoding="utf8").split()))
    pasta.mkdir(parents=True, exist_ok=True)
    linhas_csv = []
    for i, nome in enumerate(nomes, 1):
        if not re.fullmatch(r"(?:3a|3b|6a|j3)_\d{8}\.nc", nome):
            raise ValueError(nome)
        n = pasta / nome
        if baixar and not n.exists():
            print(f"Baixando {nome} ({i}/{len(nomes)})", flush=True)
            baixa(n)
        linhas_csv.extend(passa(n))
    linhas_csv = sorted(set(linhas_csv), key=lambda r: (r[2], r[1]))
    if not linhas_csv:
        raise ValueError("Sem observações na área")
    pontos = [r[3:5] for r in linhas_csv]
    continente = distancias(pontos, [l for l in linhas if l[0] != l[-1]])
    ilhas = distancias(pontos, [l for l in linhas if l[0] == l[-1]])
    arq = pasta / "observacoes.csv"
    with arq.with_suffix(".tmp").open("w", newline="", encoding="utf8") as z:
        w = csv.writer(z)
        w.writerow(["uf", "satelite", "utc", "lat", "lon", "hs_m", "arquivo", "costa_km", "continente_km", "ilhas_km"])
        for r, c, i in zip(linhas_csv, continente, ilhas):
            w.writerow((*r, round(min(c, i), 3), round(c, 3), round(i, 3)))
    arq.with_suffix(".tmp").replace(arq)
    print(f"{len(linhas_csv)} pontos de {linhas_csv[0][2]} a {linhas_csv[-1][2]}")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pasta", type=Path, required=True, help="pasta externa pros NetCDF e observacoes.csv")
    p.add_argument("--baixar", action="store_true", help="baixa da NOAA os arquivos que faltam")
    args = p.parse_args()
    gera(args.pasta, args.baixar)
