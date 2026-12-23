"""Monta a previsão do dia: busca, calcula, escreve site/dados/previsao.json e guarda o histórico."""
from __future__ import annotations

import json
import math
from datetime import date, datetime, timedelta
from pathlib import Path

from . import fontes, texto
from .fontes import LOCAL
from .mare import Mare
from .nota import avalia, mare as gosto_mare, rotulo
from .onda import Alcance, na_praia
from .sol import lua, nasce_poe

RAIZ = Path(__file__).resolve().parent.parent
DIAS = 7
VENTOS = ["calmo", "terral", "terral de lado", "lateral", "maral de lado", "maral"]


def le(nome: str):
    return json.loads((RAIZ / "dados" / nome).read_text(encoding="utf-8"))


def arred(x, casas=0):
    if x is None:
        return None
    return round(x, casas) if casas else round(x)


def percentil(hb: float, quantis: list[float], valores: list[float]) -> int:
    """Posição de hb no histórico do mês, de 1 a 99."""
    if hb <= valores[0]:
        return max(1, round(100 * quantis[0] * hb / valores[0])) if valores[0] else 1
    for q0, q1, a, b in zip(quantis, quantis[1:], valores, valores[1:]):
        if hb <= b:
            return round(100 * (q0 + (q1 - q0) * ((hb - a) / (b - a) if b > a else 1)))
    return 99


def janela(horas: list[dict]) -> dict | None:
    """Melhor trecho do dia: a hora de maior nota e as vizinhas que perdem menos de 0,7."""
    h = [x for x in horas if x["nota"] is not None]
    if not h:
        return None
    k = max(range(len(h)), key=lambda i: (h[i]["nota"], -i))
    a = b = k
    while b - a < 4:
        esq = h[a - 1]["nota"] if a and h[a]["h"] - h[a - 1]["h"] == 1 else -1
        dir_ = h[b + 1]["nota"] if b + 1 < len(h) and h[b + 1]["h"] - h[b]["h"] == 1 else -1
        if max(esq, dir_) < h[k]["nota"] - 0.7:
            break
        if esq >= dir_:
            a -= 1
        else:
            b += 1
    t = h[a:b + 1]
    meio = h[k]
    med = lambda c: sum(x[c] for x in t) / len(t)  # noqa: E731
    return {"ini": t[0]["h"], "fim": t[-1]["h"], "pico": meio["h"], "nota": meio["nota"], "rotulo": rotulo(meio["nota"]),
            "hb": med("hb"), "tp": meio["tp"], "dir": meio["dir"], "kmh": med("kmh"), "vdir": meio["vdir"], "vento": meio["vento"], "mare": meio["mare"]}


def confianca(d: int, total: list, outros: list, desacordo: list) -> str:
    """Cai com a distância no tempo e quando os modelos discordam da tendência."""
    nivel = 2 if d <= 2 else 1 if d <= 4 else 0
    faixa = range(24 * d, min(24 * d + 24, len(total)))
    for o in outros:
        r = [b / a for a, b in zip(total, o) if a and b]
        if len(r) < 48:
            continue
        base = sorted(r)[len(r) // 2]
        dif = [abs(o[i] / total[i] / base - 1) for i in faixa if i < len(o) and o[i] and total[i]]
        if dif and sum(dif) / len(dif) > 0.22:
            nivel -= 1
            break
    v = [desacordo[i] for i in faixa if i < len(desacordo) and desacordo[i] is not None]
    if v and sum(v) / len(v) > 11:
        nivel -= 1
    return ["baixa", "média", "alta"][max(0, nivel)]


def monta(agora: datetime, mar: dict, ar: dict) -> dict:
    cfg, alc, clima = le("praias.json")["praias"], le("alcance.json"), le("clima.json")
    maregrafo = Mare.carrega(RAIZ / "dados/mare_ubu.json")
    hoje = agora.astimezone(LOCAL).replace(hour=0, minute=0, second=0, microsecond=0)
    horas = [hoje + timedelta(hours=i) for i in range(24 * DIAS)]
    chave = [t.strftime("%Y-%m-%dT%H:%M") for t in horas]
    im, iv = {t: i for i, t in enumerate(mar["horas"])}, {t: i for i, t in enumerate(ar["horas"])}

    def em(lista, indice, t):
        i = indice.get(t)
        return lista[i] if i is not None and i < len(lista) else None

    nivel = [maregrafo.nivel(t) for t in horas]
    enchendo = [maregrafo.nivel(t + timedelta(minutes=10)) > maregrafo.nivel(t - timedelta(minutes=10)) for t in horas]
    extremos = maregrafo.extremos(horas[0], horas[-1] + timedelta(hours=1))
    pontos = sorted({tuple(p["ponto_modelo"]) for p in cfg})
    lat0, lon0 = sum(p["lat"] for p in alc["praias"].values()) / len(cfg), sum(p["lon"] for p in alc["praias"].values()) / len(cfg)

    dias = []
    for d in range(DIAS):
        dia = (hoje + timedelta(days=d)).date()
        n, p = nasce_poe(dia, lat0, lon0)
        dias.append({"data": dia.isoformat(), "semana": texto.DIAS[dia.weekday()], "nasce": n.astimezone(LOCAL).strftime("%H:%M"),
                     "poe": p.astimezone(LOCAL).strftime("%H:%M"), **lua(horas[24 * d] + timedelta(hours=12)),
                     "_ini": n.astimezone(LOCAL), "_fim": p.astimezone(LOCAL)})

    nos = []
    for k, _ in enumerate(pontos):
        p = mar["pontos"][k]
        nos.append({"lat": p["lat"], "lon": p["lon"], "total": [arred(em(p["total"], im, t), 2) for t in chave], "trens": [[], [], []]})

    praias = []
    for ip, c in enumerate(cfg):
        a, k = alc["praias"][c["id"]], pontos.index(tuple(c["ponto_modelo"]))
        alcance, pm, pv = Alcance(alc["periodos"], a["tabela"]), mar["pontos"][k], ar["pontos"][ip]
        s = {x: [] for x in ("hb", "tp", "dir", "nota", "vento", "kmh", "vdir", "rajada", "teto", "entra", "tpd")}
        partes = {x: [] for x in ("tamanho", "periodo", "vento", "mare")}
        chega = [[], [], []]
        maximo = {}
        lista = []
        for i, t in enumerate(chave):
            trens = [{"h": em(x["h"], im, t), "t": em(x["t"], im, t), "dir": em(x["dir"], im, t), "id": j} for j, x in enumerate(pm["trens"])]
            tem = any(x["h"] is not None for x in trens)
            r = na_praia(trens, em(pm["periodo"], im, t), alcance, a["prof_ponto"], c.get("fator", 1)) if tem else {"hb": None, "tp": None, "dir": None, "trens": []}
            kmh, vd, rj = em(pv["kmh"], iv, t), em(pv["dir"], iv, t), em(pv["rajada"], iv, t)
            qm = gosto_mare(nivel[i], enchendo[i], c.get("mare"))
            n = avalia(r["hb"], r["tp"], kmh, vd, a["olha"], qm) if r["hb"] is not None else {"nota": None}
            s["hb"].append(arred(r["hb"], 2)), s["tp"].append(arred(r["tp"], 1)), s["dir"].append(arred(r["dir"]))
            s["kmh"].append(arred(kmh)), s["vdir"].append(arred(vd)), s["rajada"].append(arred(rj))
            s["nota"].append(n["nota"]), s["vento"].append(VENTOS.index(n["vento"]) if n.get("vento") else None), s["teto"].append(n.get("teto"))
            manda = r["trens"][r["manda"]] if r.get("tp") else None  # o trem que mais pesa é o que o surfista vê
            s["entra"].append(arred(100 * manda["chega"]) if manda else None), s["tpd"].append(arred(manda["tp"], 1) if manda else None)
            for x in partes:
                partes[x].append(n.get("partes", {}).get(x))
            maximo = n.get("maximo") or maximo
            por_id = {x["id"]: x for x in r["trens"]}
            for j in range(3):
                x = por_id.get(j)
                chega[j].append(arred(x["hb"], 2) if x else None)
                if len(nos[k]["trens"][j]) <= i:
                    nos[k]["trens"][j].append([arred(x["h"], 2), arred(x["tp"], 1), arred(x["dir"])] if x else None)
            perto = min(extremos, key=lambda e: abs(e["hora"] - horas[i]))
            fase = perto["tipo"] if abs(perto["hora"] - horas[i]) <= timedelta(minutes=45) else "enchendo" if enchendo[i] else "secando"
            lista.append({"i": i, "h": i % 24, "t": horas[i], "hb": r["hb"], "tp": manda["tp"] if manda else None, "dir": r["dir"], "nota": n["nota"], "kmh": kmh, "vdir": vd, "vento": n.get("vento"), "mare": fase})
        por_dia = []
        for d, D in enumerate(dias):
            luz = [x for x in lista[24 * d:24 * d + 24] if D["_ini"] - timedelta(minutes=35) <= x["t"] <= D["_fim"] - timedelta(minutes=15)]
            j = janela(luz)
            if j:
                maior = max(x["hb"] for x in luz if x["hb"] is not None)
                mes = clima["praias"][c["id"]][int(D["data"][5:7]) - 1]
                j = {**{x: (arred(v, 2) if isinstance(v, float) else v) for x, v in j.items()}, "texto": texto.da_praia(j), "vento_dia": texto.vento_do_dia(luz),
                     "tamanho": texto.tamanho(j["hb"]), "corpo": texto.corpo(j["hb"]), "percentil": percentil(maior, clima["quantis"], mes)}
            por_dia.append(j)
        praias.append({"id": c["id"], "nome": c["nome"], "cidade": c["cidade"], "lat": a["lat"], "lon": a["lon"], "olha": a["olha"], "no": k,
                       "prof_ponto": a["prof_ponto"], "dist_ponto_km": a["dist_ponto_km"], "sobre": c.get("sobre", ""), "certeza": c.get("certeza", ""),
                       "camera": c.get("camera"), "mare": c.get("mare", {}).get("texto") if c.get("mare") else None,
                       **s, "partes": {x: v for x, v in partes.items() if any(y is not None for y in v)}, "maximo": maximo, "chega": chega, "dias": por_dia})

    for d, D in enumerate(dias):
        D["confianca"] = confianca(d, [em(mar["pontos"][-1]["total"], im, t) for t in chave],
                                   [[em(o, im, t) for t in chave] for o in mar["pontos"][-1].get("outros", [])],
                                   [em(ar["pontos"][0]["desacordo"], iv, t) for t in chave])
        ordem = sorted((p for p in praias if p["dias"][d]), key=lambda p: -p["dias"][d]["nota"])
        D["melhor"] = ordem[0]["id"] if ordem else None
        # {quando} vira "Hoje", "Amanhã" ou o dia da semana no navegador, na data de quem está lendo
        D["manchete"] = texto.manchete("{quando}", ordem[0]["nome"], ordem[0]["dias"][d]) if ordem else "{quando} ainda sem previsão"
        del D["_ini"], D["_fim"]

    agua = em(mar.get("agua", []), im, agora.astimezone(LOCAL).strftime("%Y-%m-%dT%H:00"))
    pv = ar["pontos"][0]
    return {
        "gerado_em": agora.astimezone(LOCAL).isoformat(timespec="minutes"),
        "ondas": {"fonte": "MFWAM (Météo-France), via Open-Meteo", "rodada": mar.get("rodada"), "obtido_em": mar.get("obtido_em"), "velho": mar.get("velho", False)},
        "vento": {"fonte": ar["fonte"], "obtido_em": ar.get("obtido_em"), "velho": ar.get("velho", False)},
        "horas": chave, "dias": dias, "ventos": VENTOS, "agua": arred(agua),
        "ar": [arred(em(pv["ar"], iv, t)) for t in chave], "chuva": [arred(em(pv["chuva"], iv, t), 1) for t in chave],
        "mare": {"nivel": [round(z, 2) for z in nivel], "medio": round(maregrafo.medio, 2),
                 "extremos": [{"hora": e["hora"].strftime("%Y-%m-%dT%H:%M"), "altura": e["altura"], "tipo": e["tipo"]} for e in extremos]},
        "nos": nos, "praias": praias,
        "clima": {"de": clima["de"], "ate": clima["ate"]},
    }


def resumo_historico(p: dict) -> dict:
    """Só o que serve para conferir depois: seis horários por dia, por praia."""
    idx = [i for i in range(len(p["horas"])) if i % 24 in (6, 8, 10, 12, 14, 16)]
    return {"gerado_em": p["gerado_em"], "vento": p["vento"]["fonte"], "horas": [p["horas"][i] for i in idx],
            "praias": {x["id"]: {c: [x[c][i] for i in idx] for c in ("hb", "tp", "dir", "nota", "kmh", "vdir")} for x in p["praias"]}}


def confere(p: dict) -> None:
    """Barreira antes de gravar: previsão quebrada não substitui a de ontem."""
    for x in p["praias"]:
        amanha = [v for v in x["hb"][24:72] if v is not None]
        if len(amanha) < 40 or not all(0 <= v < 9 for v in amanha):
            raise ValueError(f"{x['nome']}: onda faltando ou fora do possível nos próximos dias")
        if sum(v is not None for v in x["nota"][24:72]) < 40:
            raise ValueError(f"{x['nome']}: nota faltando nos próximos dias")


def principal(agora: datetime | None = None) -> dict:
    agora = agora or datetime.now(LOCAL)
    cfg, alc = le("praias.json")["praias"], le("alcance.json")["praias"]
    pontos = sorted({tuple(p["ponto_modelo"]) for p in cfg})
    # vento medido um pouco para fora da areia, na direção para onde a praia olha
    fora = []
    for c in cfg:
        a = alc[c["id"]]
        r = math.radians(a["olha"])
        fora.append((a["lat"] + 3 / 111.2 * math.cos(r), a["lon"] + 3 / 111.2 / math.cos(math.radians(a["lat"])) * math.sin(r)))
    pasta = RAIZ / "dados/ultimo"
    mar, _ = fontes.com_memoria("ondas", [lambda: fontes.ondas(pontos, DIAS + 1)], pasta, agora)
    ar, _ = fontes.com_memoria("vento", [lambda: fontes.vento_openmeteo(fora, DIAS + 1), lambda: fontes.vento_noruega(fora, DIAS + 1)], pasta, agora)
    p = monta(agora, mar, ar)
    confere(p)
    saida = RAIZ / "site/dados/previsao.json"
    saida.parent.mkdir(parents=True, exist_ok=True)
    saida.write_text(json.dumps(p, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    hist = RAIZ / "dados/historico" / f"{p['horas'][0][:10]}.json"
    hist.parent.mkdir(parents=True, exist_ok=True)
    hist.write_text(json.dumps(resumo_historico(p), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return p
