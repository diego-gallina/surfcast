"""Monitor prospectivo do mar aberto +24h. Não ajusta pesos nem altera a previsão.

python ferramentas/satelite/monitor.py --pasta /tmp/monitor-ondas
Requer numpy, scipy e h5py apenas para ler as passagens da NOAA.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
import json
import math
import os
from pathlib import Path
import statistics as st
import sys
from urllib.error import HTTPError

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))
from ferramentas.satelite import confere_24h as estudo
from surfcast import fontes

CORTE = date(2026, 12, 29)
ATRASO = 8  # A NOAA pode revisar os arquivos nos primeiros sete dias.
DIAS = 28
PESOS = (.50, .30, .00, .20)  # MFWAM, GFS, GWAM e ECMWF. Congelados antes da primeira observação.
SATELITES = ("3a", "3b", "6a", "j3")
CELULAS = [p for lote in estudo.LOTES for p in lote]
CAMPO = "wave_height_previous_day1"


def janela(hoje):
    fim = hoje - timedelta(days=ATRASO)
    inicio = max(CORTE + timedelta(days=1), fim - timedelta(days=DIAS - 1))
    return [inicio + timedelta(days=i) for i in range((fim - inicio).days + 1)]


def previsoes(dias):
    bruto = fontes.busca(fontes.MARINHA, {
        **fontes._pontos(CELULAS), "timezone": "UTC", "cell_selection": "nearest",
        "hourly": CAMPO, "models": ",".join(estudo.MODELOS),
        "start_date": dias[0].isoformat(), "end_date": dias[-1].isoformat(),
    })
    campos = [f"{CAMPO}_{m}" for m in estudo.MODELOS]
    horas = [f"{dia}T{h:02}:00" for dia in dias for h in range(24)]
    grade = {}
    for d in bruto:
        q = round(d["latitude"], 4), round(d["longitude"], 4)
        if q not in CELULAS or q in grade:
            raise ValueError(f"Célula inesperada ou repetida em {q}")
        h = d["hourly"]
        if d["utc_offset_seconds"] or h["time"] != horas:
            raise ValueError(f"Horários divergentes em {q}")
        if any(d["hourly_units"][k] != "m" or len(h[k]) != len(horas) for k in campos):
            raise ValueError(f"Série incompleta ou unidade inesperada em {q}")
        grade[q] = {t: v for t, *v in zip(horas, *(h[k] for k in campos))
                    if all(isinstance(x, (float, int)) and math.isfinite(x) and 0 <= x < 15 for x in v)}
        # Nesta célula já faltava MFWAM em 2026. Não deslocar as medições
        # pra outra célula, nem excluir se ela voltar a ter os quatro modelos.
        if q != (-20.75, -40.5) and len(grade[q]) < .90 * len(horas):
            raise ValueError(f"Menos de 90% das horas com os quatro modelos em {q}")
    if set(grade) != set(CELULAS):
        raise ValueError("Faltam células na resposta do Open-Meteo")
    return grade


def observacoes(pasta, dias):
    from ferramentas.satelite import extrai_satelite as sat

    def le(n):
        if not n.exists():
            try:
                sat.baixa(n)
            except HTTPError as e:
                if e.code == 404:  # Há dias sem arquivo de determinada missão.
                    return None
                raise
        return list(sat.passa(n))

    pedidos = [pasta / f"{s}_{d:%Y%m%d}.nc" for d in dias for s in SATELITES]
    amostras, faltam, datas = [], [], set()
    with ThreadPoolExecutor(max_workers=3) as ex:
        for n, bloco in zip(pedidos, ex.map(le, pedidos)):
            if bloco is None:
                faltam.append(n.name)
                continue
            datas.add(n.stem[-8:])
            amostras.extend(bloco)
    if len(datas) < len(dias):
        raise ValueError("Há dias sem nenhum arquivo da NOAA")
    if not amostras:
        return [], faltam
    costa = json.loads((RAIZ / "dados/litoral.json").read_bytes())["linhas"]
    pontos = [r[3:5] for r in amostras]
    dist = sat.distancias(pontos, costa)
    return [{"satelite": r[1], "utc": r[2], "lat": r[3], "lon": r[4],
             "hs_m": r[5], "costa_km": round(km, 3)} for r, km in zip(amostras, dist)], faltam


def compara(pares):
    """Mesmo erro do estudo, em centímetros. Cada dia UTC pesa uma vez por estado."""
    saida = {}
    for uf, lado in (("ES", 1), ("SP", -1)):
        locais = [p for p in pares if (p[1][0] + 22) * lado > 0]
        diarios = estudo.diarios(locais, PESOS)
        resultados = {"pares": len(locais), "dias": len(diarios), "diarios_cm": {
            dia: {"mfwam": round(v[0], 4), "mix": round(v[-1], 4)} for dia, v in sorted(diarios.items())}}
        if diarios:
            base = st.fmean(v[0] for v in diarios.values())
            mix = st.fmean(v[-1] for v in diarios.values())
            resultados.update(mfwam_cm=round(base, 3), mix_cm=round(mix, 3),
                              diferenca_cm=round(mix - base, 3),
                              dias_mix_melhor=sum(v[-1] < v[0] - 1e-9 for v in diarios.values()))
        saida[uf] = resultados
    return saida


def monitora(hoje, pasta):
    dias = janela(hoje)
    dados = {"execucao_utc": str(hoje), "pesos": dict(zip(estudo.MODELOS, PESOS)),
             "campo": CAMPO, "corte_exclusivo": str(CORTE), "atraso_dias": ATRASO,
             "janelas_sobrepostas": True, "estados": {}}
    if not dias:
        dados["situacao"] = "Aguardando o primeiro dia após o corte com a defasagem de oito dias."
        return dados
    dados.update(inicio=str(dias[0]), fim=str(dias[-1]))
    grade = previsoes(dias)
    amostras, faltam = observacoes(pasta, dias)
    pares = estudo.pareia(amostras, grade, costa=15, raio=15)
    dados.update(estados=compara(pares), arquivos_ausentes=faltam, amostras=len(amostras),
                 celulas=len(grade), celulas_com_dados=sum(bool(v) for v in grade.values()))
    if len(dias) == DIAS and not dados["estados"]["ES"]["dias"]:
        dados["erro"] = "Janela completa sem nenhum par no ES. Confira a cobertura dos modelos e satélites."
    return dados


def resumo(dados):
    linhas = ["## Ondas no mar aberto em 24 h", ""]
    if "inicio" in dados:
        linhas += [f"{dados['inicio']} a {dados['fim']} (UTC). Erro absoluto médio com o mesmo peso por dia.",
                   "", "| Estado | Dias | Pares | MFWAM | Mix | Mix menos MFWAM |",
                   "|---|---:|---:|---:|---:|---:|"]
        for uf, r in dados["estados"].items():
            colunas = (f"{r['mfwam_cm']:.2f} cm | {r['mix_cm']:.2f} cm | {r['diferenca_cm']:+.2f} cm"
                       if r["dias"] else "— | — | sem pares")
            linhas.append(f"| {uf} | {r['dias']} | {r['pares']} | {colunas} |")
        linhas += ["", "Diferença negativa favorece o mix fixo de 50% MFWAM, 30% GFS e 20% ECMWF. "
                   "Em SP é só comparação. O trabalho não altera os pesos.",
                   "", f"{dados['celulas_com_dados']} de {dados['celulas']} células com dados. "
                   f"{len(dados['arquivos_ausentes'])} arquivos ausentes na NOAA. "
                   "As janelas semanais se sobrepõem. Não some seus dias.",
                   "", "Altura significativa em mar aberto. A amostra não mede a quebra na praia. "
                   "[NOAA CoastWatch](https://coastwatch.noaa.gov/) e [Open-Meteo](https://open-meteo.com/) (CC BY 4.0)."]
    for campo in ("situacao", "erro"):
        if campo in dados:
            linhas += ["", dados[campo]]
    return "\n".join(linhas) + "\n"


def principal(pasta):
    pasta.mkdir(parents=True, exist_ok=True)
    hoje = datetime.now(timezone.utc).date()
    try:
        dados = monitora(hoje, pasta)
    except Exception as e:
        dados = {"execucao_utc": str(hoje), "erro": f"Falha na verificação de ondas ({type(e).__name__}) {e}"}
    (pasta / "monitor.json").write_text(json.dumps(dados, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    texto = resumo(dados)
    print(texto)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as arq:
            arq.write(texto)
    if "erro" in dados:
        raise SystemExit(1)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--pasta", type=Path, required=True)
    principal(cli.parse_args().pasta)
