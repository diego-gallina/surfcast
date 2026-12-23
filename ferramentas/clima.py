"""O que é normal em cada praia em cada mês: quantis do maior mar do dia, de 2022 até hoje.

Refaz as ondas de cada praia com o arquivo do MFWAM e a mesma física da previsão. Serve para o
site dizer "maior que 70% dos dias de julho aqui".

Uso: python ferramentas/clima.py [ano inicial]   (grava dados/clima.json)
"""
import json
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
from surfcast.fontes import MARINHA, TRENS, busca  # noqa: E402
from surfcast.onda import Alcance, na_praia  # noqa: E402

QUANTIS = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.99]


def quantil(v, q):
    v = sorted(v)
    k = q * (len(v) - 1)
    i = int(k)
    return v[i] + (v[min(i + 1, len(v) - 1)] - v[i]) * (k - i)


if __name__ == "__main__":
    ano = int(sys.argv[1]) if len(sys.argv) > 1 else 2022
    cfg = json.loads((RAIZ / "dados/praias.json").read_text(encoding="utf-8"))["praias"]
    alc = json.loads((RAIZ / "dados/alcance.json").read_text(encoding="utf-8"))
    fim = date.today() - timedelta(days=2)
    campos = ["wave_period"] + [f"{t}_{c}" for t in TRENS for c in ("height", "period", "direction")]
    arquivo = {}
    for lat, lon in sorted({tuple(p["ponto_modelo"]) for p in cfg}):
        arquivo[(lat, lon)] = busca(MARINHA, {
            "latitude": lat, "longitude": lon, "hourly": ",".join(campos), "models": "meteofrance_wave", "cell_selection": "nearest",
            "start_date": f"{ano}-01-01", "end_date": fim.isoformat(), "timezone": "America/Sao_Paulo"})["hourly"]
    fora = {"de": f"{ano}-01-01", "ate": fim.isoformat(), "quantis": QUANTIS, "praias": {}}
    for p in cfg:
        h, a = arquivo[tuple(p["ponto_modelo"])], alc["praias"][p["id"]]
        alcance, dia = Alcance(alc["periodos"], a["tabela"]), defaultdict(float)
        for i, t in enumerate(h["time"]):
            if 5 <= int(t[11:13]) <= 18:
                trens = [{"h": h[f"{x}_height"][i], "t": h[f"{x}_period"][i], "dir": h[f"{x}_direction"][i]} for x in TRENS]
                dia[t[:10]] = max(dia[t[:10]], na_praia(trens, h["wave_period"][i], alcance, a["prof_ponto"], p.get("fator", 1))["hb"])
        mes = defaultdict(list)
        for d, v in dia.items():
            mes[int(d[5:7])].append(v)
        fora["praias"][p["id"]] = [[round(quantil(mes[m], q), 2) for q in QUANTIS] for m in range(1, 13)]
        print(f"{p['nome']:12} mediana do maior mar do dia, jan a dez:", " ".join(f"{l[5]:.2f}" for l in fora["praias"][p["id"]]))
    (RAIZ / "dados/clima.json").write_text(json.dumps(fora, separators=(",", ":")) + "\n", encoding="utf-8")
