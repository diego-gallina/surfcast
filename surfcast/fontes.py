"""Busca dos dados brutos, com novas tentativas e fontes reserva.

Ondas:  Open-Meteo Marine, modelo MFWAM da Météo-France (~8 km), que separa os trens de onda.
        Contra a boia ES-1: erro médio de 11 cm, viés de -2 cm.
Vento:  Open-Meteo, média de ECMWF, GFS e Météo-France. Contra a mesma boia: erro 28% menor que
        o do GFS sozinho. Reserva: MET Norway, que usa o ECMWF fora da Escandinávia.

Se tudo falhar, vale a última busca boa guardada em dados/ultimo/, e o site avisa.
"""
from __future__ import annotations

import json
import math
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from http.client import HTTPException
from pathlib import Path

LOCAL = timezone(timedelta(hours=-3))  # sem horário de verão desde 2019
MARINHA = "https://marine-api.open-meteo.com/v1/marine"
TEMPO = "https://api.open-meteo.com/v1/forecast"
NORUEGA = "https://api.met.no/weatherapi/locationforecast/2.0/compact"
AGENTE = os.environ.get("SURFCAST_AGENTE", "DaPraCair/1.0 (https://surf.dgo.fi/)")
MFWAM = "meteofrance_wave"
GFS = "ncep_gfswave025"
GWAM = "dwd_gwam"
NOAA = "nomads"
FONTES = {MFWAM: "MFWAM da Météo-France via Open-Meteo", GFS: "GFS Wave da NOAA via Open-Meteo",
          GWAM: "GWAM do DWD via Open-Meteo", NOAA: "GFS Wave da NOAA via NOMADS"}
TRENS = ("swell_wave", "secondary_swell_wave", "wind_wave")
TERCEIRO = "tertiary_swell_wave"
CAMPOS_MAR = ["wave_height", "wave_period", "wave_direction"] + [
    f"{t}_{c}" for t in TRENS for c in ("height", "period", "direction")]
MODELOS_VENTO = ("ecmwf_ifs", "gfs_seamless", "meteofrance_seamless")


class FonteFora(Exception):
    pass


def busca(url: str, params: dict, tentativas: int = 4, espera: float = 4.0) -> dict | list:
    """GET em JSON. Tenta de novo em falha de rede e 5xx; cota estourada (429) não adianta insistir."""
    endereco = f"{url}?{urllib.parse.urlencode(params, safe=',')}"
    erro = "sem resposta"
    for k in range(tentativas):
        if k:
            time.sleep(espera * 2 ** (k - 1))
        try:
            with urllib.request.urlopen(urllib.request.Request(endereco, headers={"User-Agent": AGENTE}), timeout=25) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            try:
                corpo = e.read(300).decode("utf-8", "replace")
            except (OSError, HTTPException):
                corpo = "resposta cortada"
            erro = f"HTTP {e.code}: {corpo}"
            if e.code in (400, 401, 403, 404) or (e.code == 429 and "aily" in corpo):
                break
        except (OSError, HTTPException, ValueError) as e:
            erro = f"{type(e).__name__}: {e}"
    raise FonteFora(f"{urllib.parse.urlparse(url).hostname}: {erro}")


def _lista(r) -> list:
    return r if isinstance(r, list) else [r]


def _pontos(pontos) -> dict:
    return {"latitude": ",".join(f"{a:.4f}" for a, _ in pontos), "longitude": ",".join(f"{o:.4f}" for _, o in pontos)}


def _mar_valido(h: dict, horas: list[str], dias: int = 3) -> bool:
    """Cobertura por ponto, inclusive quando há direção mas as alturas vêm nulas."""
    def serie(c):
        return isinstance(h.get(c), list) and len(h[c]) == len(horas)

    trens = TRENS + ((TERCEIRO,) if f"{TERCEIRO}_height" in h else ())
    campos = CAMPOS_MAR + ([f"{TERCEIRO}_{c}" for c in ("height", "period", "direction")] if len(trens) > 3 else [])
    if len(horas) < 24 * dias or h.get("time") != horas or not all(serie(c) for c in campos):
        return False
    if any(v is not None and (not isinstance(v, (int, float)) or not math.isfinite(v)
           or not 0 <= v <= (360 if c.endswith("direction") else 35 if c.endswith("period") else 30))
           for c in campos for v in h[c]):
        return False
    if sum(v is not None for v in h["wave_height"]) < 48:
        return False

    def completo(i):
        total = h["wave_height"][i]
        if total is None or not 0 <= total < 30:
            return False
        presentes = [t for t in trens if h[f"{t}_height"][i] is not None]
        ativos = [t for t in presentes if h[f"{t}_height"][i] > .02]
        if not ativos:
            return bool(presentes) and total <= .05
        return all((h[f"{t}_period"][i] or 0) > .5 and h[f"{t}_direction"][i] is not None
                   for t in ativos)

    return all(sum(completo(i) for i in range(inicio + 5, inicio + 19)) >= 12
               for inicio in range(0, 24 * dias, 24))


def _pontos_molhados(pontos, base, grade, parcial=False):
    """Preserva a ordem original. Um vizinho só serve se a carta e a série horária concordarem."""
    def consulta(lote, selecao):
        dados = _lista(busca(MARINHA, {**base, **_pontos(lote), "cell_selection": selecao,
                                      "hourly": ",".join(CAMPOS_MAR), "models": "meteofrance_wave"}))
        if not dados or len(dados) != len(lote) or not all(
            isinstance(d, dict) and isinstance(d.get("hourly"), dict)
            and all(isinstance(d.get(k), (int, float)) for k in ("latitude", "longitude")) for d in dados
        ):
            raise FonteFora("MFWAM devolveu um lote incompleto")
        return dados

    def coordenada(d):
        return round(d["latitude"], 4), round(d["longitude"], 4)

    dias = max(3, base["forecast_days"] - 1)
    dados = consulta(pontos, "sea")
    horas = next((d["hourly"].get("time") for d in dados if d["hourly"].get("time")), None)
    try:
        inicio = datetime.fromisoformat(horas[0])
        if inicio.hour or inicio.minute or any(
            t != (inicio + timedelta(hours=i)).isoformat(timespec="minutes") for i, t in enumerate(horas)
        ):
            raise ValueError
    except (TypeError, IndexError, ValueError, KeyError):
        raise FonteFora("MFWAM sem horários consecutivos desde a meia-noite") from None
    faltam = []
    for i, (p, d) in enumerate(zip(pontos, dados)):
        local = coordenada(d)
        if (local != p and local not in grade.get(p, {})) or not _mar_valido(d["hourly"], horas, dias):
            faltam.append(i)
    if faltam:
        # Uma só chamada extra, apenas com os pontos necessários.
        lote = list(dict.fromkeys(q for i in faltam for q in grade.get(pontos[i], {})))
        try:
            opcoes = {coordenada(d): d for d in consulta(lote, "nearest")
                      if _mar_valido(d["hourly"], horas, dias)} if lote else {}
        except FonteFora:
            if not parcial:
                raise
            opcoes = {}
        for i in faltam:
            p = pontos[i]
            escolhido = next((q for q in grade.get(p, {}) if q in opcoes), None)
            if escolhido is None:
                if parcial:
                    dados[i] = None
                    continue
                raise FonteFora(f"MFWAM sem série completa na área de {p}")
            print(f"  ondas: {p} sem célula adequada, usando {escolhido}")
            dados[i] = opcoes[escolhido]
    return dados


def ponto_mar(local, h, profundidade, modelo):
    trens = [{"h": h[f"{t}_height"], "t": h[f"{t}_period"], "dir": h[f"{t}_direction"]}
             for t in (*TRENS, TERCEIRO) if f"{t}_height" in h]
    if modelo == GWAM:
        for t, trem in zip(TRENS, trens):
            if f"{t}_peak_period" in h:
                trem["tp"] = h[f"{t}_peak_period"]
    return {"lat": local[0], "lon": local[1], "prof": profundidade, "modelo": modelo,
            "total": h["wave_height"], "periodo": h["wave_period"], "dir": h["wave_direction"], "trens": trens}


def ondas(pontos: list[tuple[float, float]], dias: int, grade=None, parcial=False) -> dict:
    """Trens de onda por hora em cada ponto, e a altura total de outros modelos para medir a concordância."""
    base = {"timezone": "America/Sao_Paulo", "forecast_days": dias, "cell_selection": "sea"}
    grade = grade or {}
    r = _pontos_molhados(pontos, base, grade, parcial)
    primeiro = next((d for d in r if d), None)
    if not primeiro:
        raise FonteFora("MFWAM sem nenhum ponto utilizável")
    fora = {"horas": primeiro["hourly"]["time"], "pontos": []}
    for p, d in zip(pontos, r):
        if not d:
            fora["pontos"].append(None)
            continue
        local = round(d["latitude"], 4), round(d["longitude"], 4)
        fora["pontos"].append(ponto_mar(local, d["hourly"], grade.get(p, {}).get(local), MFWAM))
    bons = [p for p in fora["pontos"] if p]
    base.update(_pontos([(p["lat"], p["lon"]) for p in bons]))
    # o resto é bônus: se faltar, a previsão sai do mesmo jeito
    try:
        o = _lista(busca(MARINHA, {**base, "hourly": "wave_height", "models": "ecmwf_wam,ncep_gfswave025"}, 2))
        for p, d in zip(bons, o):
            if d["hourly"]["time"] == fora["horas"]:
                p["outros"] = [v for k, v in d["hourly"].items() if k.startswith("wave_height")
                               and isinstance(v, list) and len(v) == len(fora["horas"])
                               and all(x is None or isinstance(x, (float, int)) and 0 <= x < 30 for x in v)]
    except (FonteFora, KeyError, TypeError):
        pass
    try:
        a = _lista(busca(MARINHA, {**base, "hourly": "sea_surface_temperature"}, 2))
        fora["agua"] = a[0]["hourly"]["sea_surface_temperature"]
    except (FonteFora, KeyError, IndexError, TypeError):
        pass
    try:
        m = busca("https://marine-api.open-meteo.com/data/meteofrance_wave/static/meta.json", {}, 2)
        fora["rodada"] = datetime.fromtimestamp(m["last_run_initialisation_time"], LOCAL).isoformat(timespec="minutes")
    except (FonteFora, KeyError, ValueError, OverflowError, TypeError, OSError):
        pass
    return fora


def mar_aberto(pontos: list[tuple[float, float]], dias: int, horas: tuple[int, ...], modelo=MFWAM) -> dict:
    """O mar como um todo (altura, período e direção) longe da costa, só nas horas pedidas. É o que o mapa desenha lá fora."""
    r = _lista(busca(MARINHA, {**_pontos(pontos), "timezone": "America/Sao_Paulo", "forecast_days": dias, "cell_selection": "sea",
                               "hourly": "wave_height,wave_period,wave_direction", "models": modelo}, 2))
    if not r or len(r) != len(pontos) or not r[0].get("hourly", {}).get("time"):
        raise FonteFora("mar aberto sem pontos ou horários")
    quais = [i for i, t in enumerate(r[0]["hourly"]["time"]) if int(t[11:13]) in horas]
    if not quais:
        raise FonteFora("mar aberto sem horários pro mapa")
    fora = {"horas": [r[0]["hourly"]["time"][i] for i in quais], "pontos": [], "fonte": FONTES[modelo]}
    usados = set()
    for d in r:
        lat, lon = round(d["latitude"], 4), round(d["longitude"], 4)
        if d["hourly"]["time"] != r[0]["hourly"]["time"]:
            raise FonteFora("Horários divergentes em mar aberto")
        if (lat, lon) in usados:
            continue
        usados.add((lat, lon))
        h = d["hourly"]
        fora["pontos"].append({"lat": lat, "lon": lon, **{k: [h[c][i] for i in quais] for k, c in (("h", "wave_height"), ("t", "wave_period"), ("dir", "wave_direction"))}})
    if sum(p["h"][0] is not None for p in fora["pontos"]) < 0.7 * len(pontos):
        raise FonteFora("mar aberto veio vazio")
    return fora


def _uv(kmh: float, graus: float) -> tuple[float, float]:
    a = math.radians(graus)
    return kmh * math.sin(a), kmh * math.cos(a)


def _de_uv(u: float, v: float) -> tuple[float, float]:
    return math.hypot(u, v), math.degrees(math.atan2(u, v)) % 360


def vento_openmeteo(pontos, dias: int) -> dict:
    campos = "wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,precipitation"
    r = _lista(busca(TEMPO, {**_pontos(pontos), "hourly": campos, "models": ",".join(MODELOS_VENTO), "timezone": "America/Sao_Paulo",
                             "forecast_days": dias, "wind_speed_unit": "kmh", "cell_selection": "sea"}))
    fora = {"fonte": "ECMWF, GFS e Météo-France, via Open-Meteo", "horas": r[0]["hourly"]["time"], "pontos": []}
    for d in r:
        h, n = d["hourly"], len(d["hourly"]["time"])
        if h["time"] != fora["horas"]:
            raise FonteFora("Horários divergentes no vento")
        p = {"kmh": [], "dir": [], "rajada": [], "ar": [], "chuva": [], "desacordo": []}
        for i in range(n):
            pega = lambda c: [x for x in (h.get(f"{c}_{m}", [None] * n)[i] for m in MODELOS_VENTO) if x is not None]  # noqa: E731
            uv = [_uv(s, a) for s, a in ((h.get(f"wind_speed_10m_{m}", [None] * n)[i], h.get(f"wind_direction_10m_{m}", [None] * n)[i]) for m in MODELOS_VENTO) if s is not None and a is not None]
            if uv:
                u, v = sum(x[0] for x in uv) / len(uv), sum(x[1] for x in uv) / len(uv)
                _, rumo = _de_uv(u, v)
                # velocidade pela média das velocidades: a média vetorial some quando os modelos divergem de rumo
                p["kmh"].append(sum(math.hypot(*x) for x in uv) / len(uv))
                p["dir"].append(rumo)
                p["desacordo"].append(max(math.hypot(x[0] - u, x[1] - v) for x in uv))
            else:
                p["kmh"].append(None), p["dir"].append(None), p["desacordo"].append(None)
            for c, k in (("wind_gusts_10m", "rajada"), ("temperature_2m", "ar"), ("precipitation", "chuva")):
                x = pega(c)
                p[k].append(sum(x) / len(x) if x else None)
        fora["pontos"].append(p)
    if sum(v is not None for v in fora["pontos"][0]["kmh"]) < 48:
        raise FonteFora("Open-Meteo devolveu vento vazio")
    return fora


def vento_noruega(pontos, dias: int) -> dict:
    hoje = datetime.now(LOCAL).replace(hour=0, minute=0, second=0, microsecond=0)
    horas = [hoje + timedelta(hours=i) for i in range(24 * dias)]
    fora = {"fonte": "MET Norway (base ECMWF)", "reserva": True, "horas": [t.strftime("%Y-%m-%dT%H:%M") for t in horas], "pontos": []}
    for lat, lon in pontos:
        serie = busca(NORUEGA, {"lat": f"{lat:.4f}", "lon": f"{lon:.4f}"})["properties"]["timeseries"]
        ts, us, vs, ar, ch = [], [], [], [], []
        for x in serie:
            d = x["data"]["instant"]["details"]
            u, v = _uv(d["wind_speed"] * 3.6, d["wind_from_direction"])
            ts.append(datetime.fromisoformat(x["time"].replace("Z", "+00:00")))
            us.append(u), vs.append(v), ar.append(d.get("air_temperature"))
            um, seis = x["data"].get("next_1_hours"), x["data"].get("next_6_hours")
            ch.append(um["details"].get("precipitation_amount") if um else seis["details"].get("precipitation_amount", 0) / 6 if seis else None)
        p = {"kmh": [], "dir": [], "rajada": [], "ar": [], "chuva": [], "desacordo": []}
        if len(ts) < 2 or any(a >= b for a, b in zip(ts, ts[1:])):
            raise FonteFora("MET Norway sem sequência de horários")
        j = 0
        for t in horas:
            while j < len(ts) - 2 and ts[j + 1] <= t:
                j += 1
            if t < ts[0] - timedelta(hours=1) or t > ts[-1]:
                k = {"kmh": None, "dir": None, "ar": None, "chuva": None}
            else:
                a = min(1.0, max(0.0, (t - ts[j]) / (ts[j + 1] - ts[j])))
                kmh, rumo = _de_uv(us[j] + a * (us[j + 1] - us[j]), vs[j] + a * (vs[j + 1] - vs[j]))
                k = {"kmh": kmh, "dir": rumo, "ar": ar[j] + a * (ar[j + 1] - ar[j]), "chuva": ch[j]}
            for c, v in {**k, "rajada": None, "desacordo": None}.items():
                p[c].append(v)
        fora["pontos"].append(p)
        time.sleep(0.3)
    return fora


def video_no_ar(video: str) -> bool | None:
    """O YouTube ainda mostra este vídeo dentro de outros sites? None quando não deu para saber.

    Transmissão ao vivo troca de endereço quando a câmera reinicia; aí o site passa a abrir a
    transmissão atual do canal.
    """
    u = "https://www.youtube.com/oembed?" + urllib.parse.urlencode({"url": f"https://www.youtube.com/watch?v={video}", "format": "json"})
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": AGENTE}), timeout=15) as r:
            return bool(json.load(r).get("title"))
    except urllib.error.HTTPError as e:
        return False if e.code in (400, 401, 403, 404) else None
    except (OSError, HTTPException, ValueError):
        return None


def com_memoria(nome: str, funcoes: list, pasta: Path, agora: datetime, max_dias: float = 4) -> tuple[dict, list[str]]:
    """Tenta cada fonte na ordem. Se todas caírem, usa a última busca boa, se ainda servir."""
    avisos, arq = [], pasta / f"{nome}.json"
    for f in funcoes:
        try:
            d = f()
            d["obtido_em"] = agora.isoformat(timespec="minutes")
            pasta.mkdir(parents=True, exist_ok=True)
            arq.write_text(json.dumps(_curto(d), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
            return d, avisos
        except FonteFora as e:
            print(f"  {nome}: {e}")
            avisos.append(str(e))
    if arq.exists():
        d = json.loads(arq.read_text(encoding="utf-8"))
        idade = agora - datetime.fromisoformat(d["obtido_em"])
        if idade < timedelta(days=max_dias):
            d["velho"] = True
            return d, avisos
    raise FonteFora(f"{nome}: nenhuma fonte respondeu e não há busca recente guardada")


def _curto(x):
    if isinstance(x, float):
        return round(x, 2)
    if isinstance(x, dict):
        return {k: v if k in ("lat", "lon") else _curto(v) for k, v in x.items()}
    if isinstance(x, list):
        return [_curto(v) for v in x]
    return x
