"""Refaz as provas de precisão que o site mostra, contra a boia ES-1 do SiMCosta (Linhares, 20 m).

Uso: python ferramentas/confere_boia.py        (leva cerca de um minuto)

Ondas: altura do MFWAM contra a medida, de ago/2023 a mar/2024, quando o sensor funcionou.
Período: a estimativa do período de pico de surfcast/onda.py contra o medido.
Vento: cada modelo e a média usada no site contra o anemômetro, em 2026.
Nota: como ela se distribui com as ondas do arquivo e o vento medido de 2023 a 2026.

O arquivo dos modelos junta as primeiras horas de cada rodada. Ou seja: isto mede a qualidade do
dado de entrada, não o acerto com vários dias de antecedência.
"""
import json
import math
import statistics as st
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
from surfcast.fontes import MARINHA, MODELOS_VENTO, TRENS, FonteFora, busca  # noqa: E402
from surfcast.nota import avalia  # noqa: E402
from surfcast.onda import Alcance, na_praia, periodos_de_pico  # noqa: E402

LAT, LON = -19.6864, -39.7691
UTC = timezone.utc


def boia(campos: str, de: datetime, ate: datetime) -> dict[datetime, dict]:
    """Médias horárias do que a boia registrou."""
    partes = []
    t = de
    while t < ate:
        partes.append((t, min(t + timedelta(days=60), ate)))
        t += timedelta(days=60)
    pega = lambda p: busca("https://simcosta.furg.br/api/intrans_data", {"boiaID": 516, "type": "json", "time1": int(p[0].timestamp()), "time2": int(p[1].timestamp()) - 1, "params": campos})  # noqa: E731
    horas = defaultdict(lambda: defaultdict(list))
    with ThreadPoolExecutor(3) as ex:
        for bloco in ex.map(pega, partes):
            for r in bloco:
                h = (datetime.fromisoformat(r["timestamp"][:19]) + timedelta(minutes=30)).replace(minute=0, second=0, microsecond=0)
                for c in campos.split(","):
                    if r.get(c) is not None:
                        horas[h][c].append(r[c])
    return {h: dict(v) for h, v in horas.items()}


def erro(nome, previsto, medido, unidade):
    e = [a - b for a, b in zip(previsto, medido)]
    rmse = math.sqrt(st.mean(x * x for x in e))
    print(f"  {nome:34} n={len(e):5}  viés {st.mean(e):+.2f}  erro médio {st.mean(map(abs, e)):.2f}  RMSE {rmse:.2f} {unidade}  r={st.correlation(previsto, medido):.2f}")
    return rmse


def ondas():
    print("ONDAS, ago/2023 a mar/2024")
    b = boia("Hsig,Tp", datetime(2023, 8, 25, tzinfo=UTC), datetime(2024, 4, 1, tzinfo=UTC))
    campos = ["wave_height", "wave_period"] + [f"{t}_{c}" for t in TRENS for c in ("height", "period", "direction")]
    m = busca(MARINHA, {"latitude": LAT, "longitude": LON, "hourly": ",".join(campos), "models": "meteofrance_wave", "start_date": "2023-08-25", "end_date": "2024-03-31", "timezone": "UTC", "cell_selection": "sea"})["hourly"]
    hs, tp = [], []
    for i, t in enumerate(m["time"]):
        r = b.get(datetime.fromisoformat(t))
        if not r or m["wave_height"][i] is None:
            continue
        alt = [x for x in r.get("Hsig", []) if 0.2 < x < 6]  # fora disso a boia estava em terra ou com defeito
        if not alt:
            continue
        hs.append((m["wave_height"][i], st.mean(alt)))
        per = [x for x in r.get("Tp", []) if 2 < x < 25]
        trens = [{"h": m[f"{x}_height"][i], "t": m[f"{x}_period"][i]} for x in TRENS if m[f"{x}_height"][i] and m[f"{x}_period"][i]]
        if per and trens:
            periodos_de_pico(trens, m["wave_period"][i])
            maior = max(trens, key=lambda x: x["h"])
            if maior["h"] ** 2 >= 0.6 * sum(x["h"] ** 2 for x in trens):  # só quando um trem manda no mar
                tp.append((maior["tp"], st.mean(per)))
    erro("altura significativa, MFWAM", *zip(*hs), "m")
    erro("período de pico estimado", *zip(*tp), "s")


def vento():
    print("VENTO, fev a out/2026")
    b = boia("Avg_Wnd_Sp,Avg_Wnd_Dir_N", datetime(2026, 2, 10, tzinfo=UTC), datetime(2026, 10, 20, tzinfo=UTC))
    h = busca("https://historical-forecast-api.open-meteo.com/v1/forecast", {"latitude": LAT, "longitude": LON, "hourly": "wind_speed_10m", "models": ",".join(MODELOS_VENTO), "start_date": "2026-02-10", "end_date": "2026-10-20", "timezone": "UTC", "wind_speed_unit": "ms", "cell_selection": "sea"})["hourly"]
    linhas = []
    for i, t in enumerate(h["time"]):
        r = b.get(datetime.fromisoformat(t))
        v = [h[f"wind_speed_10m_{m}"][i] for m in MODELOS_VENTO]
        if r and r.get("Avg_Wnd_Sp") and None not in v:
            linhas.append((*v, st.mean(v), st.mean(r["Avg_Wnd_Sp"])))
    c = list(zip(*linhas))
    rm = [erro(n, x, c[-1], "m/s") for n, x in zip((*MODELOS_VENTO, "média dos três (a do site)"), c)]
    print(f"  a média erra {100 * (1 - rm[-1] / rm[1]):.0f}% menos que o GFS sozinho; RMSE de {rm[-1] * 3.6:.1f} km/h")


def nota():
    print("NOTA, ondas do arquivo com vento medido, das 5h às 17h")
    b = boia("Avg_Wnd_Sp,Avg_Wnd_Dir_N", datetime(2023, 8, 24, tzinfo=UTC), datetime.now(UTC) - timedelta(days=3))
    cfg = json.loads((RAIZ / "dados/praias.json").read_text(encoding="utf-8"))["praias"]
    alc = json.loads((RAIZ / "dados/alcance.json").read_text(encoding="utf-8"))
    campos = ["wave_period"] + [f"{t}_{c}" for t in TRENS for c in ("height", "period", "direction")]
    arq = {}
    for lat, lon in {tuple(p["ponto_modelo"]) for p in cfg}:
        arq[(lat, lon)] = busca(MARINHA, {"latitude": lat, "longitude": lon, "hourly": ",".join(campos), "models": "meteofrance_wave", "cell_selection": "nearest", "start_date": "2023-08-24", "end_date": (datetime.now() - timedelta(days=3)).date().isoformat(), "timezone": "UTC"})["hourly"]
    for p in cfg:
        a, h = alc["praias"][p["id"]], arq[tuple(p["ponto_modelo"])]
        al, dia = Alcance(alc["periodos"], a["tabela"]), defaultdict(list)
        for i, t in enumerate(h["time"]):
            t = datetime.fromisoformat(t)
            r, loc = b.get(t), t - timedelta(hours=3)
            if not 5 <= loc.hour <= 17 or not r or not r.get("Avg_Wnd_Sp") or not r.get("Avg_Wnd_Dir_N"):
                continue
            uv = [(s * math.sin(math.radians(d)), s * math.cos(math.radians(d))) for s, d in zip(r["Avg_Wnd_Sp"], r["Avg_Wnd_Dir_N"])]
            u, v = st.mean(x[0] for x in uv), st.mean(x[1] for x in uv)
            o = na_praia([{"h": h[f"{x}_height"][i], "t": h[f"{x}_period"][i], "dir": h[f"{x}_direction"][i]} for x in TRENS], h["wave_period"][i], al, a["prof_ponto"], p.get("fator", 1))
            dia[loc.date()].append(avalia(o["hb"], o["tp"], math.hypot(u, v) * 3.6, math.degrees(math.atan2(u, v)) % 360, a["olha"], None)["nota"])
        m = [max(v) for v in dia.values() if len(v) >= 8]
        print(f"  {p['nome']:12} {len(m)} dias; melhor hora do dia: bom ou mais em {100 * sum(x >= 6 for x in m) / len(m):.0f}%, muito bom ou mais em {100 * sum(x >= 7.5 for x in m) / len(m):.0f}%, clássico em {100 * sum(x >= 9 for x in m) / len(m):.1f}%")


if __name__ == "__main__":
    for prova in (ondas, vento, nota):
        try:
            prova()
        except FonteFora as e:
            print(f"  não deu para conferir agora: {e}")
