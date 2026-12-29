"""Corrige a altura no ES sem misturar a direção de trens de ondas distintos."""
from math import isfinite

from . import fontes as f

MODELOS = (f.MFWAM, f.GFS, "ecmwf_wam025")
PESOS = (0.5, 0.3, 0.2)


def razao(mfwam, gfs, ecmwf):
    """Hs do conjunto sobre Hs do MFWAM na MESMA célula offshore do teste."""
    valores = mfwam, gfs, ecmwf
    if not all(type(x) in (float, int) and isfinite(x) and 0 <= x < 30 for x in valores):
        return None
    if mfwam <= 0.05:
        return None
    r = sum(w*x for w, x in zip(PESOS, valores)) / mfwam
    # Evita amplificar ruído na calmaria ou duplicar uma série por erro de grade.
    return r if 0.5 <= r <= 2 else None


def consulta(locais, horas):
    """Uma busca em lote. Rejeita células vizinhas não previstas, fuso ou horas diferentes."""
    campos = [f"wave_height_{m}" for m in MODELOS]
    dados = f._lista(f.busca(f.MARINHA, {
        **f._pontos(sorted(locais)), "models": ",".join(MODELOS), "hourly": "wave_height",
        "timezone": "America/Sao_Paulo", "cell_selection": "nearest", "forecast_days": len(horas)//24,
    }, 3))
    saida = {}
    for d in dados:
        if not isinstance(d, dict) or d.get("utc_offset_seconds") != -10800:
            continue
        q = round(d["latitude"], 4), round(d["longitude"], 4)
        if q not in locais or q in saida or d["hourly"].get("time") != horas:
            continue
        h = d["hourly"]
        if not all(d["hourly_units"].get(k) == "m" and isinstance(h.get(k), list)
                   and len(h[k]) == len(horas) for k in campos):
            continue
        saida[q] = [razao(*v) for v in zip(*(h[k] for k in campos))]
    return saida


def ajusta(mar, previsao, pontos, reserva):
    """Transporta a variação relativa da grade comum pro MFWAM costeiro nativo."""
    if mar.get("velho"):
        return mar, {}
    uf = {g["id"]: g["uf"] for g in previsao["regioes"]}
    praias = previsao["praias"]
    # Um nó compartilhado com SP nunca recebe ajuste.
    es = {x["no"] for x in praias if uf[x["regiao"]] == "ES"}
    es -= {x["no"] for x in praias if uf[x["regiao"]] != "ES"}
    opcoes = {i: reserva[pontos[i]] for i in es if mar["pontos"][i].get("modelo") == f.MFWAM}
    if not opcoes:
        return mar, {}
    grade = consulta({q for lista in opcoes.values() for q in lista}, mar["horas"])
    novos, fatores = list(mar["pontos"]), {}
    for i, locais in opcoes.items():
        pm = mar["pontos"][i]
        series = [grade[q] for q in locais if q in grade]
        if not series:
            continue
        # A cada hora usa o primeiro ponto autorizado que tenha o trio completo.
        escala = [next((v for v in vs if v is not None), None) if total is not None and total > .05 else None
                  for vs, total in zip(zip(*series), pm["total"])]
        if not any(escala):
            continue
        def aplica(alturas):
            return [h*r if r is not None and h is not None else h for h, r in zip(alturas, escala)]
        # Mantém as proporções, os períodos, as direções e o fundo do ponto costeiro.
        novos[i] = {**pm, "total": aplica(pm["total"]),
                    "trens": [{**t, "h": aplica(t["h"])} for t in pm["trens"]]}
        fatores[i] = escala
    return {**mar, "pontos": novos}, fatores


def identifica(nova, original, horas, fatores):
    """Distingue a previsão publicada do MFWAM puro nas comparações e no placar."""
    indice = {h: i for i, h in enumerate(horas)}
    indices = [indice.get(f"{d['data']}T{h:02}:00") for d in nova["dias"]
               for h in range(nova["primeira"], nova["ultima"]+1)]
    n, total = 0, 0
    for atual, antes in zip(nova["praias"], original["praias"]):
        escala = fatores.get(atual["no"])
        if escala is None:
            continue
        mix = [round(100*h) if i is not None and escala[i] is not None and h is not None else None
               for i, h in zip(indices, atual["hb"])]
        if any(h is not None for h in mix):
            atual["mix_es_cm"] = mix
            atual["modelos_cm"] = {"mfwam": [round(100*h) if h is not None else None for h in antes["hb"]]}
            n += 1
            total += sum(h is not None for h in mix)
    if n:
        nova["ondas"].pop("rodada", None)  # os modelos podem ter sido emitidos em ciclos diferentes
        nova["ondas"]["mix_es"] = {"praias": n, "horas": total, "pesos": dict(zip(MODELOS, PESOS))}
    print(f"  mix ES: {n} praias, {total} horas com 50% MFWAM, 30% GFS e 20% ECMWF")
    es = {g["id"] for g in nova["regioes"] if g["uf"] == "ES"}
    esperadas = sum(h is not None for x in original["praias"] if x["regiao"] in es for h in x["hb"])
    if total < esperadas:
        print(f"::warning::Mix ES com cobertura parcial em {total} de {esperadas} horas. Demais horas usam a fonte anterior.")
