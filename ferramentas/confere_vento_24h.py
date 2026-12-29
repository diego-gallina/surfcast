"""Prova retroativa de velocidade do vento em +24 h. Só Python padrão.

python ferramentas/confere_vento_24h.py PASTA [--baixar] [--json]

Sem --baixar, só lê os arquivos de PASTA. Com a opção, baixa os ausentes.
O alvo é a velocidade entre 5h e 18h de Brasília (8h a 21h UTC, inclusive).
Cada local tem seu próprio conjunto de horas comparáveis. O INMET mede vento
em terra e a consulta pede células de mar. Não transfira esses pesos pra areia.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import statistics as st
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zipfile import ZipFile

UTC = timezone.utc
MODELOS = {"ECMWF": "ecmwf_ifs", "GFS": "gfs_seamless", "Météo-France": "meteofrance_seamless"}
# Períodos disponíveis no arquivo usado. O último dia de previsão é inclusivo.
LOCAIS = {
    "es1": ("Linhares, boia ES-1", -19.6864, -39.7691, "2026-08-01", "2026-12-24"),
    "A612": ("Vitória, terra", -20.27083332, -40.30583333, "2026-08-01", "2026-11-30"),
    "A634": ("Vila Velha, terra", -20.46694443, -40.40388888, "2026-08-01", "2026-11-30"),
    "A765": ("Bertioga, terra", -23.84472221, -46.14333333, "2026-01-01", "2026-07-01"),
}
CAMPOS = "Avg_Wnd_Sp,Avg_Wnd_Dir_N"


def baixa(pasta):
    def salva(nome, url, **params):
        destino = pasta / nome
        if destino.exists():
            return
        if params:
            url += "?" + urllib.parse.urlencode(params, safe=",")
        pedido = urllib.request.Request(url, headers={"User-Agent": "DaPraCair/1.0 (https://surf.dgo.fi/)"})
        with urllib.request.urlopen(pedido, timeout=120) as resposta:
            dados = resposta.read()
        if nome.endswith(".json"):
            json.loads(dados)
        elif not dados.startswith(b"PK"):
            raise ValueError("O INMET não devolveu um ZIP")
        destino.write_bytes(dados)

    pasta.mkdir(exist_ok=True, parents=True)
    salva("2026.zip", "https://portal.inmet.gov.br/uploads/dadoshistoricos/2026.zip")
    for codigo, (_, lat, lon, de, ate) in LOCAIS.items():
        salva(f"{codigo}_ar_{de}_{ate}.json", "https://previous-runs-api.open-meteo.com/v1/forecast",
              latitude=lat, longitude=lon, start_date=de, end_date=ate, timezone="UTC", wind_speed_unit="ms",
              cell_selection="sea", models=",".join(MODELOS.values()),
              hourly="wind_speed_10m_previous_day1,wind_direction_10m_previous_day1")
    datas = ["2026-08-01", "2026-09-20", "2026-11-09", "2026-12-25"]
    for de, ate in zip(datas, datas[1:]):
        ini, fim = (int(datetime.fromisoformat(d).replace(tzinfo=UTC).timestamp()) for d in (de, ate))
        salva(f"es1_{CAMPOS}_{de}_{ate}.json", "https://simcosta.furg.br/api/intrans_data",
              boiaID=516, type="json", time1=ini, time2=fim-1, params=CAMPOS)


def observacoes(pasta, codigo):
    if codigo == "es1":
        # Como em confere_boia.py, cada amostra entra na hora cheia mais próxima.
        amostras = {}
        for arq in sorted(pasta.glob(f"es1_{CAMPOS}_*.json")):
            for linha in json.loads(arq.read_bytes()):
                t = datetime.fromisoformat(linha["timestamp"].replace("Z", "+00:00")).astimezone(UTC)
                v = linha["Avg_Wnd_Sp"]
                if v is not None and math.isfinite(v) and v >= 0:
                    amostras[t] = v
        horas = defaultdict(list)
        for t, v in amostras.items():
            h = (t + timedelta(minutes=30)).replace(minute=0, second=0, microsecond=0)
            horas[h].append(v)
        return {h: st.fmean(v) for h, v in horas.items()}

    with ZipFile(pasta / "2026.zip") as z:
        nome, = [p for p in z.namelist() if f"_{codigo}_" in p and p.upper().endswith(".CSV")]
        linhas = list(csv.reader(z.read(nome).decode("latin-1").splitlines(), delimiter=";"))
    cab = next(i for i, l in enumerate(linhas) if "Hora UTC" in l)
    coluna = linhas[cab].index("VENTO, VELOCIDADE HORARIA (m/s)")
    resultado = {}
    for linha in linhas[cab+1:]:
        if not linha or not linha[coluna].strip():
            continue
        v = float(linha[coluna].replace(",", "."))
        if math.isfinite(v) and v >= 0:
            t = datetime.strptime(" ".join(linha[:2]), "%Y/%m/%d %H%M UTC").replace(tzinfo=UTC)
            resultado[t] = v
    return resultado


def pares(pasta, codigo):
    _, _, _, de, ate = LOCAIS[codigo]
    arq = json.loads((pasta / f"{codigo}_ar_{de}_{ate}.json").read_bytes())
    medicoes = observacoes(pasta, codigo)
    h = arq["hourly"]
    # A série Météo-France não tem valores neste recorte de Bertioga.
    modelos = list(MODELOS)[:2] if codigo == "A765" else list(MODELOS)
    campos = [f"wind_speed_10m_previous_day1_{MODELOS[m]}" for m in modelos]
    if arq["utc_offset_seconds"] != 0 or any(arq["hourly_units"][c] != "m/s" for c in campos):
        raise ValueError("Confira o fuso ou as unidades do Open-Meteo")
    linhas = []
    for i, momento in enumerate(h["time"]):
        t = datetime.fromisoformat(momento).replace(tzinfo=UTC)
        if not (8 <= t.hour <= 21 and t in medicoes):
            continue
        velocidades = [h[c][i] for c in campos]
        direcoes = [h[c.replace("speed", "direction")][i] for c in campos]
        if all(v is not None and math.isfinite(v) and v >= 0 for v in velocidades) and None not in direcoes:
            linhas.append((t.date(), medicoes[t] * 3.6, tuple(v * 3.6 for v in velocidades)))
    return modelos, linhas


def pesos(n):
    """Combinações convexas em passos de 5%, com a média exata entre os candidatos."""
    yield (1 / n,) * n
    for a in range(21):
        if n == 2:
            yield a / 20, (20-a) / 20
        else:
            for b in range(21-a):
                yield a / 20, b / 20, (20-a-b) / 20


def avalia(modelos, linhas):
    datas = sorted({d for d, _, _ in linhas})
    if len(datas) < 2:
        raise ValueError("Sem datas suficientes pra separar treino e teste")
    corte = datas[len(datas) * 7 // 10]
    treino = [l for l in linhas if l[0] < corte]
    teste = [l for l in linhas if l[0] >= corte]

    def calcula(x, w):
        return sum(v*p for v, p in zip(x, w))

    # Nenhuma observação do teste participa da escolha dos pesos.
    def perda(w):
        return st.fmean(abs(y-calcula(x, w)) for _, y, x in treino)

    w = min(pesos(len(modelos)), key=lambda p: (round(perda(p), 10), sum(v*v for v in p)))
    def placar(grupo):
        erros = defaultdict(list)
        for _, y, x in grupo:
            previsto = dict(zip(modelos, x))
            previsto.update(média=st.fmean(x), mediana=st.median(x), ponderada=calcula(x, w))
            for nome, valor in previsto.items():
                erros[nome].append(abs(y-valor))
        return {"de": str(grupo[0][0]), "ate": str(grupo[-1][0]), "horas": len(grupo),
                "dias": len({d for d, _, _ in grupo}), "mae_kmh": {m: round(st.fmean(e), 4) for m, e in erros.items()}}
    return {"pesos": dict(zip(modelos, w)), "treino": placar(treino), "teste": placar(teste), "total": placar(linhas)}


def principal():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pasta", type=Path)
    parser.add_argument("--baixar", action="store_true", help="Busca só arquivos que faltam na pasta")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    if args.baixar:
        baixa(args.pasta)
    resultados = {k: avalia(*pares(args.pasta, k)) for k in LOCAIS}
    if args.json:
        print(json.dumps(resultados, ensure_ascii=False, indent=2))
        return
    print("Vento +24 h, MAE em km/h nas mesmas horas. Menor é melhor.")
    print("Pesos escolhidos nos primeiros 70% dos dias. O teste usa só os dias finais.")
    for k, r in resultados.items():
        print(f"\n{LOCAIS[k][0]} ({k}) · " + ", ".join(f"{m} {w:.1%}" for m, w in r["pesos"].items()))
        for fase in ("treino", "teste"):
            p = r[fase]
            print(f"  {fase} de {p['de']} a {p['ate']} · {p['dias']} dias, {p['horas']} h · "
                  + ", ".join(f"{m} {v:.2f}" for m, v in p["mae_kmh"].items()))


if __name__ == "__main__":
    principal()
