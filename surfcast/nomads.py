"""Rota de emergência, sem depender do Open-Meteo. Um recorte serve costa, vento e mapa.

A NOAA pede dez segundos entre recortes. Por isso só baixamos quando faltam
ondas ou vento nas outras rotas e só nas horas que cercam a janela de surfe (5h às 18h).
https://nomads.ncep.noaa.gov/info.php?page=gribfilter
"""
from datetime import datetime, timedelta, timezone
from http.client import HTTPException
import math
import time
import urllib.error
import urllib.request

from . import fontes as f, grib

URL = "https://nomads.ncep.noaa.gov/cgi-bin/filter_gfswave.pl"
CAMPOS = {"wave": ("HTSGW", "PERPW", "DIRPW"), "swell_wave": ("SWELL1", "SWPER1", "SWDIR1"),
          "secondary_swell_wave": ("SWELL2", "SWPER2", "SWDIR2"), "wind_wave": ("WVHGT", "WVPER", "WVDIR"),
          f.TERCEIRO: ("SWELL3", "SWPER3", "SWDIR3")}


def _arquivo(ciclo, valido):
    h = int((valido - ciclo).total_seconds() // 3600)
    url = (f"{URL}?file=gfswave.t{ciclo:%H}z.global.0p25.f{h:03d}.grib2&all_lev=on&all_var=on"
           f"&subregion=&leftlon=311&rightlon=325&toplat=-15&bottomlat=-28"
           f"&dir=%2Fgfs.{ciclo:%Y%m%d}%2F{ciclo:%H}%2Fwave%2Fgridded")
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": f.AGENTE}), timeout=22) as r:
        return r.read(500_000)


def baixa(agora: datetime, dias: int):
    # A última corrida com pelo menos 8 h de folga que cobre hoje desde 3h de Brasília.
    inicio = agora.astimezone(f.LOCAL).replace(hour=0, minute=0, second=0, microsecond=0)
    limite = min(agora - timedelta(hours=8), inicio + timedelta(hours=3)).astimezone(timezone.utc)
    ciclo = limite.replace(hour=limite.hour // 6 * 6, minute=0, second=0, microsecond=0)
    campos = {}
    tentativas_extras, anterior = 3, None
    for dia in range(dias):
        for hora in range(3, 19, 3):
            i = dia * 24 + hora
            valido = inicio + timedelta(hours=i)
            for tentativa in range(2):
                if anterior is not None:
                    time.sleep(max(0, 10.1 - (time.monotonic() - anterior)))
                try:
                    campos[i] = grib.decodifica(_arquivo(ciclo, valido), valido, ciclo)
                    break
                except (OSError, HTTPException, ValueError) as e:
                    codigo = getattr(e, "code", None)
                    if tentativa or not tentativas_extras or codigo in (400, 401, 403, 429):
                        raise f.FonteFora(f"NOMADS sem recorte válido em {valido}: {e}") from e
                    if not campos and codigo == 404:
                        ciclo -= timedelta(hours=6)
                    tentativas_extras -= 1
                finally:
                    anterior = time.monotonic()
    return Recortes(ciclo, campos)


def _entre(a, b, fracao, angulo=False):
    if a is None or b is None:
        return a if fracao < .5 else b
    if angulo:  # graus de origem, inclusive na passagem 359° → 1°
        return (a + fracao * ((b - a + 180) % 360 - 180)) % 360
    return a + fracao * (b - a)


class Recortes:
    def __init__(self, ciclo, campos):
        self.rodada = ciclo.astimezone(f.LOCAL).isoformat(timespec="minutes")
        self.campos = campos
        self.molhados = set.intersection(*(set(c) for c in campos.values()))

    def _perto(self, ponto):
        a, o = ponto
        def distancia(q):
            return 111.195 * math.hypot(q[0] - a, (q[1] - o) * math.cos(math.radians(a)))
        q = min(self.molhados, key=distancia, default=None)
        return q if q and distancia(q) <= 40 else None

    def _pares(self, q):
        for i, c in self.campos.items():
            yield i, c[q], c[q], 0
            if i + 3 in self.campos:
                for j in (1, 2):
                    yield i + j, c[q], self.campos[i+3][q], j / 3

    def ondas(self, pontos, horas):
        resultado = {}
        for q in self.molhados.intersection(pontos):
            h = {f"{t}_{c}": [None] * len(horas) for t in CAMPOS for c in ("height", "period", "direction")}
            for i, a, b, frac in self._pares(q):
                for trem, (alt, per, rumo) in CAMPOS.items():
                    if alt not in a or alt not in b:
                        continue
                    # Não cria uma direção fictícia se trocou o trem dominante.
                    peso = frac
                    if a[rumo] is None or b[rumo] is None or abs((a[rumo] - b[rumo] + 180) % 360 - 180) > 90:
                        peso = round(frac)
                    h[trem + "_height"][i] = _entre(a[alt], b[alt], peso)
                    h[trem + "_period"][i] = _entre(a[per], b[per], peso)
                    h[trem + "_direction"][i] = _entre(a[rumo], b[rumo], peso, True)
            resultado[q] = {**h, "time": horas}
        return resultado

    def vento(self, pontos, horas):
        saida = []
        for p in pontos:
            q = self._perto(p)
            if q is None:
                raise f.FonteFora("NOMADS sem vento perto da praia")
            v = {k: [None] * len(horas) for k in ("kmh", "dir", "rajada", "ar", "chuva", "desacordo")}
            for i, a, b, frac in self._pares(q):
                s = _entre(a["WIND"], b["WIND"], frac)
                v["kmh"][i] = s * 3.6 if s is not None else None
                v["dir"][i] = _entre(a["WDIR"], b["WDIR"], frac, True)
            saida.append(v)
        return {"horas": horas, "pontos": saida, "fonte": f.FONTES[f.NOAA], "rodada": self.rodada, "reserva": True}

    def largo(self, pontos, horas, horarios):
        indices = [i for i in sorted(self.campos) if i % 24 in horarios]
        saida = []
        for q in dict.fromkeys(self._perto(p) for p in pontos):
            if q is None:
                continue
            valores = {k: [self.campos[i][q][v] for i in indices]
                       for k, v in zip(("h", "t", "dir"), CAMPOS["wave"])}
            saida.append({"lat": q[0], "lon": q[1], **valores})
        return {"horas": [horas[i] for i in indices], "pontos": saida, "fonte": f.FONTES[f.NOAA]}
