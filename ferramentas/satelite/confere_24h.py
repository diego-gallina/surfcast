"""Mar aberto +24h, previsão por célula contra altímetro, independente da nota na praia.

python ferramentas/satelite/confere_24h.py PASTA [--baixar]
PASTA deve conter observacoes.csv gerado com extrai_satelite.py.
"""
from collections import defaultdict
import argparse
import csv
from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import random
import statistics as st
import sys
import time

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))
from surfcast import fontes as f

INICIO, FIM, CORTE = "2026-01-01", "2026-12-28", "2026-09-01"
MODELOS = (f.MFWAM, f.GFS, f.GWAM, "ecmwf_wam025")
NOMES = ("MFWAM", "GFS", "GWAM", "ECMWF", "media3", "mediana3", "media4", "pesos")
# O mesmo local no oceano pra todas as grades, sem escolher pelo resultado.
LOTES = [[(-24.25,-46), (-24,-46), (-21.25,-40.75), (-21,-40.5)],
         [(-20,-39.75), (-19.75,-39.5), (-19.75,-39.75), (-19.5,-39.5)],
         [(-21.,-40.25), (-20.5,-40.), (-21.25,-40.5), (-20.25,-40.)],
         [(-19.25,-39.5), (-19.,-39.5), (-20.75,-40.25), (-24.25,-46.25)],
         [(-18.5,-39.5), (-20.,-40.), (-18.75,-39.5), (-20.5,-40.25)],
         [(-24.25,-46.75), (-24.25,-46.5), (-21.,-40.75), (-20.75,-40.5)]]


def arquivos(pasta, baixar):
    grade, ultimo = {}, None
    for lote in LOTES:
        arq = pasta/f"quatro_{INICIO}_{FIM}_{lote[0][0]}_{lote[0][1]}_{len(lote)}.json"
        if not arq.exists() and baixar:
            if ultimo is not None:
                time.sleep(max(0, 66 - (time.monotonic() - ultimo)))
            v = f.busca(f.MARINHA, {**f._pontos(lote), "timezone":"UTC", "cell_selection":"nearest",
                       "hourly":"wave_height_previous_day1", "models":",".join(MODELOS),
                       "start_date":INICIO, "end_date":FIM})
            arq.write_text(json.dumps(v), encoding="utf8")
            ultimo = time.monotonic()
        for d in json.loads(arq.read_bytes()):
            q = (round(d["latitude"], 4), round(d["longitude"], 4))
            if q not in lote or q in grade:
                raise ValueError(f"Célula inesperada em {arq.name}")
            h = d["hourly"]
            if d["utc_offset_seconds"] or any(d["hourly_units"][f"wave_height_previous_day1_{m}"] != "m"
                                               for m in MODELOS):
                raise ValueError("Confira o fuso e a unidade das alturas")
            dados = [h[f"wave_height_previous_day1_{m}"] for m in MODELOS]
            grade[q] = {hora: v for hora, *v in zip(h["time"], *dados)
                        if all(x is not None and 0 <= x < 15 for x in v)}
    if len(grade) != sum(map(len, LOTES)):
        raise ValueError("Faltam células de previsão")
    return grade


def distancia(a, b, x, y):
    return 111.195*math.hypot(a-x, math.cos(math.radians(a))*(b-y))


def pareia(amostras, grade, costa=15, raio=15):
    """Uma mediana por passagem e célula. Um ponto jamais conta em duas células."""
    blocos = defaultdict(list)
    ultimos = {}
    for r in sorted(amostras, key=lambda x: x["utc"]):
        if float(r["costa_km"]) < costa:
            continue
        a, b = float(r["lat"]), float(r["lon"])
        km, q = min((distancia(a, b, *q), q) for q in grade)
        if km > raio:
            continue
        t = datetime.fromisoformat(r["utc"]).timestamp()
        chave = r["satelite"], q
        if chave not in ultimos or t - ultimos[chave] > 120:
            ultimos[chave] = t
        blocos[chave, ultimos[chave]].append((t, float(r["hs_m"])))
    pares = []
    for ((sat, q), _), pontos in blocos.items():
        if len(pontos) < 3:
            continue
        hora = datetime.fromtimestamp(st.median(t for t, _ in pontos), timezone.utc)
        k = (hora + timedelta(minutes=30)).strftime("%Y-%m-%dT%H:00")
        if k in grade[q]:
            pares.append((k[:10], q, st.median(x for _, x in pontos), grade[q][k]))
    return pares


def pesos(treino, n=3):
    """Busca na grade de 10%, sem usar nenhum dia do teste."""
    def opcoes(k, disponivel):
        if k == 1:
            yield (disponivel/10,)
            return
        for a in range(disponivel+1):
            for resto in opcoes(k-1, disponivel-a):
                yield (a/10, *resto)
    def perda(w):
        return erros(treino, w)["pesos"]
    return min(opcoes(n, 10), key=perda)


def diarios(pares, w):
    # Evita que um dia com muitos cruzamentos domine a comparação.
    dias = defaultdict(list)
    for dia, q, obs, v in pares:
        vs = v + [st.mean(v[:3]), st.median(v[:3]), st.mean(v), sum(x*y for x,y in zip(v,w))]
        dias[dia].append([100*abs(x-obs) for x in vs])
    return {dia: [st.mean(s) for s in zip(*linhas)] for dia, linhas in dias.items()}


def erros(pares, w):
    return dict(zip(NOMES, map(st.mean, zip(*diarios(pares, w).values()))))


def diferenca(pares, w):
    """Reamostra semanas inteiras, mantendo os dias e os modelos pareados."""
    semanas = defaultdict(list)
    for dia, v in diarios(pares, w).items():
        semanas[datetime.fromisoformat(dia).isocalendar()[:2]].append(v[-1]-v[0])
    blocos = list(semanas.values())
    rng = random.Random(29)
    amostra = sorted(st.fmean(x for s in rng.choices(blocos, k=len(blocos)) for x in s)
                     for _ in range(10000))
    return len(blocos), round(amostra[250], 2), round(amostra[9749], 2)


def pontos(pares, teste, w):
    """Sem atribuir a uma praia o resultado de outra célula vizinha."""
    def le(nome):
        return json.loads((RAIZ/"dados"/f"{nome}.json").read_bytes())
    locais = {tuple(p):tuple(opcoes[0][:2]) for p,opcoes in le("grade_reserva")}
    alc = le("alcance")["praias"]
    nomes = defaultdict(list)
    for praia in le("praias")["praias"]:
        nomes[locais[tuple(alc[praia["id"]]["ponto"])]].append(praia["nome"])
    print("Primeira célula de reserva de cada pico, dias no ano/teste, erros só no teste")
    for q, picos in nomes.items():
        ano = len({p[0] for p in pares if p[1] == q})
        local = [p for p in teste if p[1] == q]
        print(q, ", ".join(picos), ano, len({p[0] for p in local}),
              *(round(v, 2) for v in erros(local,w).values()))


def conferir(pasta, baixar):
    grade = arquivos(pasta, baixar)
    with (pasta/"observacoes.csv").open(encoding="utf8") as arquivo:
        amostras = list(csv.DictReader(arquivo))
    pares = pareia(amostras, grade)
    treino = [p for p in pares if p[0] < CORTE]
    teste = [p for p in pares if p[0] >= CORTE]
    w = pesos(treino)
    print("Pesos MFWAM/GFS/GWAM ajustados até agosto", w)
    w4 = pesos(treino, 4)
    print("Pesos com ECMWF", w4)
    print("Erro absoluto médio em cm, cada dia UTC pesa igual")
    print("Amostra, células-passagens, dias,", *NOMES, "pesos4")
    def mostra(nome, linhas, intervalo=False):
        print(nome, len(linhas), len(set(t for t,*_ in linhas)), *(round(v, 2) for v in erros(linhas,w).values()),
              round(erros(linhas, w4)["pesos"], 2))
        if intervalo:
            print("  Diferença vs MFWAM, semanas e intervalo de 95% em cm. Pesos de 3 e 4 modelos",
                  diferenca(linhas,w), diferenca(linhas,w4))
    mostra("treino", treino)
    mostra("teste", teste, True)
    for uf, lado in (("ES",1), ("SP",-1)):
        mostra("teste_"+uf, [p for p in teste if (p[1][0]+22)*lado > 0], True)
    mostra("total", pares)
    for costa, raio in ((10,15), (15,12), (20,15)):
        mostra(f"teste_costa{costa}_raio{raio}", [p for p in pareia(amostras,grade,costa,raio) if p[0] >= CORTE])
    print("Dias no ano e no teste,", *NOMES)
    pontos(pares, teste, w)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("pasta", type=Path)
    cli.add_argument("--baixar", action="store_true")
    args = cli.parse_args()
    conferir(args.pasta, args.baixar)
