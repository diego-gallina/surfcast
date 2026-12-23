"""Grade de terra, mar e profundidade em volta das praias, em metros.

Terra e ilhas: OpenStreetMap (dados/litoral.json). Fundo: GEBCO 2020 (dados/fundo_gebco.json),
que tem células de ~450 m: boas para a plataforma, ruins junto da areia. Por isso, perto da
praia a profundidade segue o perfil de equilíbrio de uma praia de areia (Dean, h = A x^(2/3))
e passa aos poucos para a carta à medida que se afasta. Lajes e bancos de areia não aparecem.
"""
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

RAIZ = Path(__file__).resolve().parent.parent
LAT0, LON0 = -20.72, -40.50
R = 6371008.8
MLAT = math.radians(1) * R
MLON = MLAT * math.cos(math.radians(LAT0))
PASSO = 50.0
X0, X1, Y0, Y1 = -31000.0, 35000.0, -32000.0, 32500.0
AREIA = 0.10  # parâmetro A de Dean para areia fina a média
PEDRA = 0.45  # ilhas e lajes descem bem mais íngreme que uma praia
PERTO, LONGE = 350.0, 1100.0


def xy(lat, lon):
    return (lon - LON0) * MLON, (lat - LAT0) * MLAT


def latlon(x, y):
    return y / MLAT + LAT0, x / MLON + LON0


class Terreno:
    def __init__(self):
        lit = json.loads((RAIZ / "dados/litoral.json").read_text(encoding="utf-8"))
        self.litoral = [xy(a, o) for a, o in lit["litoral"]]
        self.ilhas = [[xy(a, o) for a, o in i["contorno"]] for i in lit["ilhas"]]
        self.praias = {k: [xy(a, o) for a, o in v] for k, v in lit["praias"].items()}
        self.nx, self.ny = int((X1 - X0) / PASSO), int((Y1 - Y0) / PASSO)
        self.costa, ilhas = self._terra()
        self.terra = self.costa | ilhas
        self.dist = ndimage.distance_transform_edt(~self.costa) * PASSO
        self.dist_ilha = ndimage.distance_transform_edt(~ilhas) * PASSO
        self.fundo = self._fundo()

    def _px(self, p):
        return (p[0] - X0) / PASSO, (p[1] - Y0) / PASSO

    def _terra(self):
        costa, ilhas = Image.new("L", (self.nx, self.ny), 0), Image.new("L", (self.nx, self.ny), 0)
        pol = [self._px(p) for p in self.litoral]
        # fecha o polígono por dentro do continente
        longe = -20 * self.nx
        ImageDraw.Draw(costa).polygon(pol + [(pol[-1][0], self.ny * 3), (longe, self.ny * 3), (longe, -self.ny * 3), (pol[0][0], -self.ny * 3)], fill=1)
        for i in self.ilhas:
            ImageDraw.Draw(ilhas).polygon([self._px(p) for p in i], fill=1, outline=1)
        return np.array(costa, dtype=bool), np.array(ilhas, dtype=bool)

    def _fundo(self):
        g = json.loads((RAIZ / "dados/fundo_gebco.json").read_text(encoding="utf-8"))
        z = np.array(g["z"], float).reshape(g["linhas"], g["colunas"])
        mar = z < -0.5
        # células que a carta chama de terra recebem o valor da célula de mar mais próxima
        ii = ndimage.distance_transform_edt(~mar, return_distances=False, return_indices=True)
        prof = -z[tuple(ii)]
        yy, xx = np.meshgrid(Y0 + (np.arange(self.ny) + 0.5) * PASSO, X0 + (np.arange(self.nx) + 0.5) * PASSO, indexing="ij")
        la, lo = latlon(xx, yy)
        carta = ndimage.map_coordinates(prof, [(la - g["lat0"]) / g["passo"], (lo - g["lon0"]) / g["passo"]], order=1, mode="nearest")
        areia = AREIA * np.maximum(self.dist, 1) ** (2 / 3)
        w = np.clip((self.dist - PERTO) / (LONGE - PERTO), 0, 1)
        h = (1 - w) * np.minimum(areia, np.maximum(carta, areia * 0.6)) + w * carta
        h = np.minimum(h, PEDRA * np.maximum(self.dist_ilha, 1) ** (2 / 3))
        h = np.where(self.terra, 0, np.maximum(h, 0.3))
        # suaviza degraus da carta (só entre células de mar) para o raio não ricochetear em ruído
        s = 180 / PASSO
        peso = ndimage.gaussian_filter((~self.terra).astype(float), s)
        liso = ndimage.gaussian_filter(h, s) / np.maximum(peso, 1e-3)
        liso = w * liso + (1 - w) * h
        return np.where(self.terra, 0, np.maximum(liso, 0.3))

    def amostra(self, campo, x, y, ordem=1):
        return ndimage.map_coordinates(campo, [(np.asarray(y) - Y0) / PASSO - 0.5, (np.asarray(x) - X0) / PASSO - 0.5], order=ordem, mode="nearest")

    def dentro(self, x, y):
        return (x > X0 + 200) & (x < X1 - 200) & (y > Y0 + 200) & (y < Y1 - 200)
