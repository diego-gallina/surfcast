"""O que é normal em cada praia em cada mês: quantis do maior mar do dia, de 2022 até hoje.

Refaz as ondas de cada praia com o arquivo do MFWAM e a mesma física da previsão. Serve para o
site dizer "maior que 70% dos dias de julho aqui".

O arquivo de cada ponto do modelo fica em dados/.arquivo/, então dá para interromper e continuar.
Um ponto por vez, com pausa: cinco anos de um ponto valem uns 130 pedidos na conta do Open-Meteo.

Uso: python ferramentas/clima.py [ano inicial]   (grava dados/clima.json)
"""
import json
import sys
import time
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from datetime import date, timedelta
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
from surfcast.fontes import MARINHA, TRENS, busca  # noqa: E402
from surfcast.onda import Alcance, na_praia  # noqa: E402

QUANTIS = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.99]
CAMPOS = ["wave_period"] + [f"{t}_{c}" for t in TRENS for c in ("height", "period", "direction")]
PAUSA = 20
GUARDA = RAIZ / "dados/.arquivo"


def quantil(v, q):
    v = sorted(v)
    k = q * (len(v) - 1)
    i = int(k)
    return v[i] + (v[min(i + 1, len(v) - 1)] - v[i]) * (k - i)


def arquivo(ponto, ano: int) -> dict:
    """Ondas hora a hora de um ponto do modelo, desde 1º de janeiro do ano inicial."""
    onde = GUARDA / f"{ano}_{ponto[0]}_{ponto[1]}.json"
    if not onde.exists():
        h = busca(MARINHA, {
            "latitude": ponto[0], "longitude": ponto[1], "hourly": ",".join(CAMPOS), "models": "meteofrance_wave", "cell_selection": "nearest",
            "start_date": f"{ano}-01-01", "end_date": (date.today() - timedelta(days=2)).isoformat(), "timezone": "America/Sao_Paulo"})["hourly"]
        GUARDA.mkdir(exist_ok=True)
        onde.write_text(json.dumps(h, separators=(",", ":")))
        time.sleep(PAUSA)
    return json.loads(onde.read_text())


def praia(p: dict, alc: dict, ano: int) -> tuple[str, list]:
    a = alc["praias"][p["id"]]
    h, alcance, dia = arquivo(a["ponto"], ano), Alcance(alc["periodos"], a["tabela"]), defaultdict(float)
    for i, t in enumerate(h["time"]):
        if 5 <= int(t[11:13]) <= 18:
            trens = [{"h": h[f"{x}_height"][i], "t": h[f"{x}_period"][i], "dir": h[f"{x}_direction"][i]} for x in TRENS]
            dia[t[:10]] = max(dia[t[:10]], na_praia(trens, h["wave_period"][i], alcance, a["prof_ponto"], p.get("fator", 1))["hb"])
    mes = defaultdict(list)
    for d, v in dia.items():
        mes[int(d[5:7])].append(v)
    return p["id"], [[round(quantil(mes[m], q), 2) for q in QUANTIS] for m in range(1, 13)]


if __name__ == "__main__":
    ano = int(sys.argv[1]) if len(sys.argv) > 1 else 2022
    cfg = json.loads((RAIZ / "dados/praias.json").read_text(encoding="utf-8"))["praias"]
    alc = json.loads((RAIZ / "dados/alcance.json").read_text(encoding="utf-8"))
    pontos = sorted({tuple(alc["praias"][p["id"]]["ponto"]) for p in cfg})
    for k, ponto in enumerate(pontos):
        ate = arquivo(ponto, ano)["time"][-1][:10]
        print(f"ponto {k + 1} de {len(pontos)}: {ponto}, até {ate}", flush=True)
    with ProcessPoolExecutor() as ex:
        feitas = dict(ex.map(praia, cfg, [alc] * len(cfg), [ano] * len(cfg)))
    for p in cfg:
        print(f"{p['nome']:20} mediana do maior mar do dia, jan a dez:", " ".join(f"{m[5]:.2f}" for m in feitas[p["id"]]))
    fora = {"de": f"{ano}-01-01", "ate": ate, "quantis": QUANTIS, "praias": feitas}
    (RAIZ / "dados/clima.json").write_text(json.dumps(fora, separators=(",", ":")) + "\n", encoding="utf-8")
