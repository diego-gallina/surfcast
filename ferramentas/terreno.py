"""Grade local de terra, mar e profundidade em volta de um ponto, em metros.

Costa: OpenStreetMap (dados/litoral.json). No OSM a terra fica sempre à esquerda de quem segue
a linha; é assim que se decide de que lado está o mar, sem depender do formato da costa.

Fundo: GEBCO 2020 perto da costa (dados/fundo.npz), com células de ~450 m: boas para a
plataforma, ruins junto da areia. Por isso, perto da praia a profundidade segue o perfil de
equilíbrio de uma praia de areia (Dean, h = A x^(2/3)) e passa aos poucos para a carta. Lajes e
bancos de areia não aparecem.
"""
import json
import math
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

RAIZ = Path(__file__).resolve().parent.parent
MLAT = math.radians(1) * 6371008.8
AREIA = 0.10  # parâmetro A de Dean para areia fina a média
PEDRA = 0.45  # ilhas e lajes descem bem mais íngreme que uma praia
ILHOTA = 1.5e6  # m²: abaixo disso é ilhota de pedra; acima, tem praia como o continente
PERTO, LONGE = 350.0, 1100.0


@lru_cache(1)
def dados():
    lit = json.loads((RAIZ / "dados/litoral.json").read_text(encoding="utf-8"))
    f = np.load(RAIZ / "dados/fundo.npz")
    areas = {k: {"z": f[f"{k}_z"].astype(float), "lat0": float(f[f"{k}_geo"][0]), "lon0": float(f[f"{k}_geo"][1]), "passo": float(f[f"{k}_geo"][2])} for k in ("es", "sp")}
    return [np.array(l) for l in lit["linhas"]], [np.array(p) for p in lit["pedras"]], areas


class Terreno:
    def __init__(self, lat: float, lon: float, oeste: float, leste: float, sul: float, norte: float, passo: float = 50.0):
        """Origem em (lat, lon); os limites são distâncias em metros a partir dela."""
        self.lat, self.lon, self.passo = lat, lon, passo
        self.mlon = MLAT * math.cos(math.radians(lat))
        self.x0, self.y0 = -oeste, -sul
        self.nx, self.ny = int((oeste + leste) / passo), int((sul + norte) / passo)
        self.x1, self.y1 = self.x0 + self.nx * passo, self.y0 + self.ny * passo
        linhas, pedras, areas = dados()
        self.area = next(a for a in areas.values() if a["lat0"] - .1 < lat < a["lat0"] + a["z"].shape[0] * a["passo"] + .1)
        self.linhas = [self._xy(l) for l in linhas]
        self.linhas = [l for l in self.linhas if l[:, 0].max() > self.x0 and l[:, 0].min() < self.x1 and l[:, 1].max() > self.y0 and l[:, 1].min() < self.y1]
        self.pedras = [self._xy(p) for p in pedras]
        self.terra, ilhota = self._terra()
        self.dist = ndimage.distance_transform_edt(~(self.terra & ~ilhota)) * passo
        self.dist_ilhota = ndimage.distance_transform_edt(~ilhota) * passo if ilhota.any() else np.full(self.terra.shape, 1e6)
        self.fundo = self._fundo()

    def _xy(self, p):
        p = np.asarray(p, float)
        return np.c_[(p[:, 1] - self.lon) * self.mlon, (p[:, 0] - self.lat) * MLAT]

    def xy(self, lat, lon):
        return (lon - self.lon) * self.mlon, (lat - self.lat) * MLAT

    def latlon(self, x, y):
        return y / MLAT + self.lat, x / self.mlon + self.lon

    def _terra(self):
        im = Image.new("L", (self.nx, self.ny), 0)
        d = ImageDraw.Draw(im)
        for l in self.linhas:
            px = np.c_[(l[:, 0] - self.x0) / self.passo, (l[:, 1] - self.y0) / self.passo]
            d.line([tuple(p) for p in px], fill=1)
        borda = np.array(im, bool)
        # a linha separa a grade em pedaços; cada trecho de costa vota: à esquerda terra, à direita mar
        rot, n = ndimage.label(~borda)
        voto = np.zeros(n + 1)
        for l in self.linhas:
            a, b = l[:-1], l[1:]
            v = b - a
            c = np.hypot(*v.T)
            ok = c > 1
            meio, nor = (a[ok] + b[ok]) / 2, np.c_[-v[ok, 1], v[ok, 0]] / c[ok, None]
            for lado in (1, -1):
                for afasta in (1.6, 2.6):
                    q = meio + lado * afasta * self.passo * nor
                    j, i = ((q[:, 0] - self.x0) / self.passo).astype(int), ((q[:, 1] - self.y0) / self.passo).astype(int)
                    dentro = (i >= 0) & (i < self.ny) & (j >= 0) & (j < self.nx)
                    np.add.at(voto, rot[i[dentro], j[dentro]], lado * np.minimum(c[ok][dentro], 200))
        voto[0] = 1  # a própria linha conta como terra
        if not self.linhas:
            voto[1:] = -1
        terra = voto[rot] > 0
        pedra = Image.new("L", (self.nx, self.ny), 0)
        for p in self.pedras:
            ImageDraw.Draw(pedra).polygon([((x - self.x0) / self.passo, (y - self.y0) / self.passo) for x, y in p], fill=1, outline=1)
        pedra = np.array(pedra, bool) & ~terra
        partes, k = ndimage.label(terra)
        tam = ndimage.sum_labels(terra, partes, np.arange(k + 1)) * self.passo ** 2
        ilhota = terra & (tam[partes] < ILHOTA)
        # pedaço cortado pela moldura não é ilhota
        for b in (partes[0], partes[-1], partes[:, 0], partes[:, -1]):
            ilhota &= ~np.isin(partes, np.unique(b[b > 0]))
        return terra | pedra, ilhota | pedra

    def _fundo(self):
        g = self.area
        yy, xx = np.meshgrid(self.y0 + (np.arange(self.ny) + .5) * self.passo, self.x0 + (np.arange(self.nx) + .5) * self.passo, indexing="ij")
        la, lo = self.latlon(xx, yy)
        i0, i1 = max(0, int((la.min() - g["lat0"]) / g["passo"]) - 3), int((la.max() - g["lat0"]) / g["passo"]) + 4
        j0, j1 = max(0, int((lo.min() - g["lon0"]) / g["passo"]) - 3), int((lo.max() - g["lon0"]) / g["passo"]) + 4
        z = g["z"][i0:i1, j0:j1]
        mar = z < -0.5
        # células que a carta chama de terra recebem o valor da célula de mar mais próxima
        ii = ndimage.distance_transform_edt(~mar, return_distances=False, return_indices=True)
        prof = -z[tuple(ii)]
        carta = ndimage.map_coordinates(prof, [(la - g["lat0"]) / g["passo"] - i0, (lo - g["lon0"]) / g["passo"] - j0], order=1, mode="nearest")
        # a carta tem buracos falsos colados na costa; aqui a plataforma desce suave, então há um limite
        carta = np.minimum(carta, 6 + 9 * self.dist / 1000)
        areia = AREIA * np.maximum(self.dist, 1) ** (2 / 3)
        w = np.clip((self.dist - PERTO) / (LONGE - PERTO), 0, 1)
        h = (1 - w) * np.minimum(areia, np.maximum(carta, areia * 0.6)) + w * carta
        h = np.minimum(h, PEDRA * np.maximum(self.dist_ilhota, 1) ** (2 / 3))
        h = np.where(self.terra, 0, np.maximum(h, 0.3))
        # suaviza degraus da carta (só entre células de mar) para o raio não ricochetear em ruído
        s = 180 / self.passo
        peso = ndimage.gaussian_filter((~self.terra).astype(float), s)
        liso = ndimage.gaussian_filter(h, s) / np.maximum(peso, 1e-3)
        liso = w * liso + (1 - w) * h
        return np.where(self.terra, 0, np.maximum(liso, 0.3))

    def amostra(self, campo, x, y, ordem=1):
        return ndimage.map_coordinates(campo, [(np.asarray(y) - self.y0) / self.passo - .5, (np.asarray(x) - self.x0) / self.passo - .5], order=ordem, mode="nearest")

    def carta(self, lat, lon) -> float:
        """Profundidade da carta em qualquer ponto da área, mesmo fora desta grade."""
        g = self.area
        return -float(ndimage.map_coordinates(g["z"], [[(lat - g["lat0"]) / g["passo"]], [(lon - g["lon0"]) / g["passo"]]], order=1, mode="nearest")[0])

    def trecho(self, lat: float, lon: float, metros: float):
        """Pontos ao longo de `metros` de linha d'água em torno de (lat, lon), e para onde a praia olha."""
        c = np.array(self.xy(lat, lon))
        melhor = None
        for l in self.linhas:
            a, b = l[:-1], l[1:]
            v = b - a
            t = np.clip(((c - a) * v).sum(1) / np.maximum((v * v).sum(1), 1e-9), 0, 1)
            d = np.hypot(*(a + t[:, None] * v - c).T)
            k = int(d.argmin())
            if melhor is None or d[k] < melhor[0]:
                melhor = (d[k], l, k, t[k])
        dist, l, k, t = melhor
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(l, axis=0).T))]
        meio, total, anel = s[k] + t * (s[k + 1] - s[k]), s[-1], np.hypot(*(l[0] - l[-1])) < 1
        alvo = meio + np.linspace(-.5, .5, 41) * metros
        alvo = alvo % total if anel else np.clip(alvo, 0, total)
        p = np.c_[np.interp(alvo, s, l[:, 0]), np.interp(alvo, s, l[:, 1])]
        v = p[-1] - p[0]
        olha = (math.degrees(math.atan2(v[0], v[1])) + 90) % 360  # mar à direita de quem segue a linha
        return p, olha, dist
