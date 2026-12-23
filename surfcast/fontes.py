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
from pathlib import Path

LOCAL = timezone(timedelta(hours=-3))  # sem horário de verão desde 2019
MARINHA = "https://marine-api.open-meteo.com/v1/marine"
TEMPO = "https://api.open-meteo.com/v1/forecast"
NORUEGA = "https://api.met.no/weatherapi/locationforecast/2.0/compact"
AGENTE = os.environ.get("SURFCAST_AGENTE", "surfcast/1.0")
TRENS = ("swell_wave", "secondary_swell_wave", "wind_wave")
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
            with urllib.request.urlopen(urllib.request.Request(endereco, headers={"User-Agent": AGENTE}), timeout=45) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            corpo = e.read(300).decode("utf-8", "replace")
            erro = f"HTTP {e.code}: {corpo}"
            if e.code in (400, 401, 403, 404) or (e.code == 429 and "aily" in corpo):
                break
        except (OSError, ValueError) as e:
            erro = f"{type(e).__name__}: {e}"
    raise FonteFora(f"{urllib.parse.urlparse(url).hostname}: {erro}")


def _lista(r) -> list:
    return r if isinstance(r, list) else [r]


def _pontos(pontos) -> dict:
    return {"latitude": ",".join(f"{a:.4f}" for a, _ in pontos), "longitude": ",".join(f"{o:.4f}" for _, o in pontos)}


def ondas(pontos: list[tuple[float, float]], dias: int) -> dict:
    """Trens de onda por hora em cada ponto, e a altura total de outros modelos para medir a concordância."""
    campos = ["wave_height", "wave_period", "wave_direction"] + [f"{t}_{c}" for t in TRENS for c in ("height", "period", "direction")]
    base = {**_pontos(pontos), "timezone": "America/Sao_Paulo", "forecast_days": dias, "cell_selection": "nearest"}
    r = _lista(busca(MARINHA, {**base, "hourly": ",".join(campos), "models": "meteofrance_wave"}))
    fora = {"horas": r[0]["hourly"]["time"], "pontos": []}
    for d in r:
        h = d["hourly"]
        fora["pontos"].append({
            "lat": round(d["latitude"], 4), "lon": round(d["longitude"], 4),
            "total": h["wave_height"], "periodo": h["wave_period"], "dir": h["wave_direction"],
            "trens": [{"h": h[f"{t}_height"], "t": h[f"{t}_period"], "dir": h[f"{t}_direction"]} for t in TRENS],
        })
    validas = sum(v is not None for v in fora["pontos"][0]["total"])
    if validas < 48:
        raise FonteFora(f"MFWAM veio com só {validas} horas válidas")
    # o resto é bônus: se faltar, a previsão sai do mesmo jeito
    try:
        o = _lista(busca(MARINHA, {**base, "hourly": "wave_height", "models": "ecmwf_wam,ncep_gfswave025"}, 2))
        for p, d in zip(fora["pontos"], o):
            p["outros"] = [v for k, v in d["hourly"].items() if k.startswith("wave_height")]
    except (FonteFora, KeyError):
        pass
    try:
        a = _lista(busca(MARINHA, {**base, "hourly": "sea_surface_temperature"}, 2))
        fora["agua"] = a[0]["hourly"]["sea_surface_temperature"]
    except (FonteFora, KeyError):
        pass
    try:
        m = busca("https://marine-api.open-meteo.com/data/meteofrance_wave/static/meta.json", {}, 2)
        fora["rodada"] = datetime.fromtimestamp(m["last_run_initialisation_time"], LOCAL).isoformat(timespec="minutes")
    except (FonteFora, KeyError):
        pass
    return fora


def mar_aberto(pontos: list[tuple[float, float]], dias: int, horas: tuple[int, ...]) -> dict:
    """O mar como um todo (altura, período e direção) longe da costa, só nas horas pedidas. É o que o mapa desenha lá fora."""
    r = _lista(busca(MARINHA, {**_pontos(pontos), "timezone": "America/Sao_Paulo", "forecast_days": dias, "cell_selection": "nearest",
                               "hourly": "wave_height,wave_period,wave_direction", "models": "meteofrance_wave"}))
    quais = [i for i, t in enumerate(r[0]["hourly"]["time"]) if int(t[11:13]) in horas]
    fora = {"horas": [r[0]["hourly"]["time"][i] for i in quais], "pontos": []}
    for (lat, lon), d in zip(pontos, r):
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
    fora = {"fonte": "MET Norway (base ECMWF)", "horas": [t.strftime("%Y-%m-%dT%H:%M") for t in horas], "pontos": []}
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
    except (OSError, ValueError):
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
