"""Monta a previsão do dia: busca, calcula, escreve site/dados/previsao.json e guarda o histórico."""
from __future__ import annotations

import json
import math
from datetime import datetime, timedelta
from pathlib import Path

from . import fontes, texto, cruzar, mistura
from .fontes import LOCAL
from .mare import Mare
from .nota import avalia, mare as gosto_mare, rotulo
from .onda import Alcance
from .rodada import Rodada
from .sol import lua, nasce_poe

RAIZ = Path(__file__).resolve().parent.parent
DIAS = 7
PRIMEIRA, ULTIMA = 5, 18  # horas do dia que interessam a quem surfa
POR_DIA = ULTIMA - PRIMEIRA + 1
LARGO = (6, 9, 12, 15, 18)  # horas do dia em que o mapa desenha o mar aberto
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
    faixa = range(POR_DIA * d, min(POR_DIA * (d + 1), len(total)))
    for o in outros:
        r = [b / a for a, b in zip(total, o) if a and b]
        if len(r) < 30:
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


def melhor_do_dia(praias: list[dict], d: int) -> dict:
    ordem = sorted((p for p in praias if p["dias"][d]), key=lambda p: -p["dias"][d]["nota"])
    # {quando} vira "Hoje", "Amanhã" ou o dia da semana no navegador, na data de quem está lendo
    if not ordem:
        return {"melhor": None, "manchete": "{quando} ainda sem previsão"}
    return {"melhor": ordem[0]["id"], "manchete": texto.manchete("{quando}", ordem[0]["nome"], ordem[0]["dias"][d], ordem[0]["artigo"])}


def aberto(largo: dict | None, dias: list[str]) -> dict | None:
    """O mar aberto enxuto para o mapa: por hora, uma lista de altura (dm), período (s) e direção (graus) de cada ponto."""
    if not largo:
        return None
    quando = {t: i for i, t in enumerate(largo["horas"])}
    ordem = [quando.get(f"{d}T{h:02}:00") for d in dias for h in LARGO]
    bons = [p for p in largo["pontos"] if all(p[c][i] is not None for c in ("h", "t", "dir") for i in ordem[:2 * len(LARGO)] if i is not None)]
    pega = lambda c, k: [[None if i is None or p[c][i] is None else round(p[c][i] * k) for p in bons] for i in ordem]  # noqa: E731
    return {"horas": list(LARGO), "onde": [[p["lat"], p["lon"]] for p in bons], "h": pega("h", 10), "tp": pega("t", 1), "dir": pega("dir", 1),
            "fonte": largo.get("fonte", fontes.FONTES[fontes.MFWAM]), "velho": largo.get("velho", False)}


def monta(agora: datetime, mar: dict, ar: dict, largo: dict | None = None) -> dict:
    cfg, alc, clima = le("praias.json"), le("alcance.json"), le("clima.json")
    lugares = cfg["praias"]
    hoje = agora.astimezone(LOCAL).replace(hour=0, minute=0, second=0, microsecond=0)
    horas = [hoje + timedelta(days=d, hours=h) for d in range(DIAS) for h in range(PRIMEIRA, ULTIMA + 1)]
    chave = [t.strftime("%Y-%m-%dT%H:%M") for t in horas]
    im, iv = {t: i for i, t in enumerate(mar["horas"])}, {t: i for i, t in enumerate(ar["horas"])}

    def em(lista, indice, t):
        i = indice.get(t)
        return lista[i] if i is not None and i < len(lista) else None

    mares = {}
    for nome, m in cfg["mares"].items():
        g = Mare.carrega(RAIZ / f"dados/mares/{m['estacao']}.json", m.get("fator", 1), m.get("atraso_min", 0))
        mares[nome] = {"nivel": [g.nivel(t) for t in horas],
                       "enche": [g.nivel(t + timedelta(minutes=10)) > g.nivel(t - timedelta(minutes=10)) for t in horas],
                       "extremos": g.extremos(hoje, hoje + timedelta(days=DIAS))}
    pontos = sorted({tuple(alc["praias"][p["id"]]["ponto"]) for p in lugares})
    nos = [{"total": [arred(em(p["total"], im, t), 2) for t in chave], "trens": [[None] * len(chave) for _ in p["trens"]]} for p in mar["pontos"]]
    dias = [{"data": (hoje + timedelta(days=d)).date().isoformat(), "semana": texto.DIAS[(hoje + timedelta(days=d)).weekday()], **lua(hoje + timedelta(days=d, hours=12))} for d in range(DIAS)]

    praias = []
    for ip, c in enumerate(lugares):
        a = alc["praias"][c["id"]]
        k, m = pontos.index(tuple(a["ponto"])), mares[c["mare_de"]]
        alcance, pm, pv = Alcance(alc["periodos"], a["tabela"]), mar["pontos"][k], ar["pontos"][ip]
        s = {x: [] for x in ("hb", "tp", "dir", "nota", "vento", "kmh", "vdir", "teto", "entra", "tpd")}
        partes = {x: [] for x in ("tamanho", "periodo", "vento", "mare")}
        chega = [[] for _ in pm["trens"]]
        maximo, lista = {}, []
        for i, t in enumerate(chave):
            r = cruzar.na_hora(pm, im.get(t), alcance, a["prof_ponto"], c.get("fator", 1))
            kmh, vd = em(pv["kmh"], iv, t), em(pv["dir"], iv, t)
            qm = gosto_mare(m["nivel"][i], m["enche"][i], c.get("mare"))
            n = avalia(r["hb"], r["tp"], kmh, vd, a["olha"], qm) if r["hb"] is not None else {"nota": None}
            manda = r["trens"][r["manda"]] if r.get("tp") else None  # o trem que mais pesa é o que o surfista vê
            for campo, v in {"hb": arred(r["hb"], 2), "tp": arred(r["tp"], 1), "dir": arred(r["dir"]), "kmh": arred(kmh), "vdir": arred(vd), "nota": n["nota"],
                             "vento": VENTOS.index(n["vento"]) if n.get("vento") else None, "teto": n.get("teto"),
                             "entra": arred(100 * manda["chega"]) if manda else None, "tpd": arred(manda["tp"], 1) if manda else None}.items():
                s[campo].append(v)
            for x in partes:
                partes[x].append(n.get("partes", {}).get(x))
            maximo = n.get("maximo") or maximo
            por_id = {x["id"]: x for x in r["trens"]}
            for j in range(len(chega)):
                x = por_id.get(j)
                chega[j].append(arred(x["hb"], 2) if x else None)
                if x:
                    nos[k]["trens"][j][i] = [arred(x["h"], 2), arred(x["tp"], 1), arred(x["dir"])]
            perto = min(m["extremos"], key=lambda e: abs(e["hora"] - horas[i]))
            fase = perto["tipo"] if abs(perto["hora"] - horas[i]) <= timedelta(minutes=45) else "enchendo" if m["enche"][i] else "secando"
            lista.append({"h": horas[i].hour, "t": horas[i], "hb": r["hb"], "tp": manda["tp"] if manda else None, "dir": r["dir"], "nota": n["nota"], "kmh": kmh, "vdir": vd, "vento": n.get("vento"), "mare": fase})
        por_dia = []
        for d, D in enumerate(dias):
            nasce, poe = nasce_poe(horas[POR_DIA * d].date(), a["lat"], a["lon"])
            luz = [x for x in lista[POR_DIA * d:POR_DIA * (d + 1)] if nasce - timedelta(minutes=35) <= x["t"] <= poe - timedelta(minutes=15)]
            j = janela(luz)
            if j:
                maior = max(x["hb"] for x in luz if x["hb"] is not None)
                mes = clima["praias"].get(c["id"], [None] * 12)[int(D["data"][5:7]) - 1]
                j = {**{x: (arred(v, 2) if isinstance(v, float) else v) for x, v in j.items()}, "texto": texto.da_praia(j), "vento_dia": texto.vento_do_dia(luz),
                     "percentil": percentil(maior, clima["quantis"], mes) if mes else None}
            por_dia.append(j)
        media = [sum(l[i] for l in a["tabela"][2:5]) / 3 for i in range(len(alc["direcoes"]))]
        sobre, certeza = texto.descreve(a["olha"], alc["direcoes"], media)
        praias.append({"id": c["id"], "nome": c["nome"], "artigo": c.get("artigo", ""), "cidade": c["cidade"], "regiao": c["regiao"], "lat": a["lat"], "lon": a["lon"], "olha": a["olha"], "no": k, "mare_de": c["mare_de"],
                       "sobre": c.get("sobre", sobre), "certeza": c.get("certeza", certeza), "camera": c.get("camera"), "mare": c.get("mare", {}).get("texto"),
                       **s, "partes": {x: v for x, v in partes.items() if any(y is not None for y in v)}, "maximo": maximo, "chega": chega, "dias": por_dia})
        if pm.get("modelo", fontes.MFWAM) != fontes.MFWAM:
            praias[-1]["fonte_ondas"] = fontes.FONTES[pm["modelo"]]

    regioes = []
    for g in cfg["regioes"]:
        dela = [p for p in praias if p["regiao"] == g["id"]]
        a, p0, ip = alc["praias"][dela[0]["id"]], mar["pontos"][dela[0]["no"]], [c["id"] for c in lugares].index(dela[0]["id"])
        por_dia = []
        for d in range(DIAS):
            n, p = (x.astimezone(LOCAL).strftime("%H:%M") for x in nasce_poe(horas[POR_DIA * d].date(), a["lat"], a["lon"]))
            por_dia.append({**melhor_do_dia(dela, d), "nasce": n, "poe": p,
                            "confianca": confianca(d, [em(p0["total"], im, t) for t in chave], [[em(o, im, t) for t in chave] for o in p0.get("outros", [])], [em(ar["pontos"][ip]["desacordo"], iv, t) for t in chave])})
        if mar.get("velho") or ar.get("velho") or any("fonte_ondas" in p for p in dela) or ar.get("reserva"):
            for dia in por_dia:
                if dia["confianca"] == "alta":
                    dia["confianca"] = "média"
        regioes.append({**g, "dias": por_dia})
    estados = {uf: [melhor_do_dia([p for p in praias if next(g["uf"] for g in cfg["regioes"] if g["id"] == p["regiao"]) == uf], d) for d in range(DIAS)] for uf in dict.fromkeys(g["uf"] for g in cfg["regioes"])}
    return {
        "gerado_em": agora.astimezone(LOCAL).isoformat(timespec="minutes"),
        "ondas": {"rodada": mar.get("rodada"), "velho": mar.get("velho", False),
                  "fonte": mar.get("fonte", fontes.FONTES[fontes.MFWAM]), "reserva": mar.get("reserva", False)},
        "vento": {"fonte": ar["fonte"], "velho": ar.get("velho", False)},
        "primeira": PRIMEIRA, "ultima": ULTIMA, "ventos": VENTOS, "desde": clima["de"][:4], "dias": dias, "regioes": regioes, "estados": estados,
        "mares": {n: {"nivel": [round(z, 2) for z in m["nivel"]], "enche": [int(x) for x in m["enche"]],
                      "extremos": [[e["hora"].strftime("%Y-%m-%dT%H:%M"), e["altura"], int(e["tipo"] == "alta")] for e in m["extremos"]]} for n, m in mares.items()},
        "nos": nos, "praias": praias, "largo": aberto(largo, [D["data"] for D in dias]),
    }


def resumo_historico(p: dict) -> dict:
    """Só o que serve para conferir depois: quatro horários por dia, nos quatro primeiros dias."""
    idx = [d * POR_DIA + h - PRIMEIRA for d in range(4) for h in (6, 9, 12, 16)]
    return {"gerado_em": p["gerado_em"], "vento": p["vento"]["fonte"], "ondas": p["ondas"],
            "reservas": {x["id"]: x["fonte_ondas"] for x in p["praias"] if "fonte_ondas" in x},
            "mix_es": {x["id"]: {"mfwam_cm": [x["modelos_cm"]["mfwam"][i] for i in idx],
                                  "publicado_cm": [x["mix_es_cm"][i] for i in idx]}
                       for x in p["praias"] if "mix_es_cm" in x},
            "horas": [6, 9, 12, 16], "de": p["dias"][0]["data"],
            "praias": {x["id"]: {c: [x[c][i] for i in idx] for c in ("hb", "tpd", "dir", "nota", "kmh", "vdir")} for x in p["praias"]}}


def confere(p: dict) -> None:
    """Barreira antes de gravar: previsão quebrada não substitui a de ontem."""
    for x in p["praias"]:
        perto = [v for v in x["hb"][POR_DIA:3 * POR_DIA] if v is not None]
        if len(perto) < 1.7 * POR_DIA or not all(0 <= v < 9 for v in perto):
            raise ValueError(f"{x['nome']}: onda faltando ou fora do possível nos próximos dias")
        if sum(v is not None for v in x["nota"][POR_DIA:3 * POR_DIA]) < 1.7 * POR_DIA:
            raise ValueError(f"{x['nome']}: nota faltando nos próximos dias")


def pontos_de_busca() -> tuple[list, list]:
    """(pontos do modelo de ondas, pontos de vento a 3 km da areia, na direção para onde a praia olha)."""
    alc, vento = le("alcance.json")["praias"], []
    for c in le("praias.json")["praias"]:
        a = alc[c["id"]]
        r = math.radians(a["olha"])
        vento.append((a["lat"] + 3 / 111.2 * math.cos(r), a["lon"] + 3 / 111.2 / math.cos(math.radians(a["lat"])) * math.sin(r)))
    return sorted({tuple(alc[c["id"]]["ponto"]) for c in le("praias.json")["praias"]}), vento


def cameras(p: dict) -> None:
    """Tira da previsão o vídeo que saiu do ar; sem ele, o site abre a transmissão atual do canal."""
    for x in p["praias"]:
        c = x["camera"]
        if c and c["tipo"] == "youtube" and fontes.video_no_ar(c["video"]) is False:
            print(f"  câmera: o vídeo de {x['nome']} saiu do ar ({c['video']}); atualize dados/praias.json")
            x["camera"] = {k: v for k, v in c.items() if k != "video"}


def com_mistura(agora, mar, ar, largo, onda, reserva):
    # O original passa pela mesma barreira e fica disponível caso a consulta adicional falhe.
    original = monta(agora, mar, ar, largo)
    confere(original)
    if mar.get("velho"):
        return original
    try:
        novo, fatores = mistura.ajusta(mar, original, onda, reserva)
        if not fatores:
            print("::warning::Mix ES sem trios válidos. Mantida a previsão original.")
            return original
        p = monta(agora, novo, ar, largo)
        confere(p)
        mistura.identifica(p, original, mar["horas"], fatores)
        return p
    except (fontes.FonteFora, ValueError, TypeError, KeyError, IndexError, ArithmeticError, AttributeError) as e:
        print(f"::warning::Mix ES indisponível. Mantida a previsão original: {e}")
        return original


def principal(agora: datetime | None = None) -> dict:
    agora = agora or datetime.now(LOCAL)
    onda, vento = pontos_de_busca()
    pasta = RAIZ / "dados/ultimo"
    def grade(nome):
        return {tuple(p): {(lat, lon): h for lat, lon, h in opcoes} for p, opcoes in le(nome)}
    rodada = Rodada(agora, DIAS, LARGO)
    reserva = grade("grade_reserva.json")
    mar, _ = fontes.com_memoria("ondas", [lambda: rodada.ondas(onda, grade("grade_ondas.json"), reserva)], pasta, agora)
    ar, _ = fontes.com_memoria("vento", rodada.ventos(vento), pasta, agora)
    try:  # é só pro desenho do mapa: se faltar, a previsão sai igual
        largo, _ = fontes.com_memoria("largo", rodada.mapas([tuple(p) for p in le("largo.json")], mar), pasta, agora)
    except fontes.FonteFora as e:
        print(f"  {e}")
        largo = None
    p = com_mistura(agora, mar, ar, largo, onda, reserva)
    if not mar.get("velho"):
        try:
            alternativas = rodada.alternativas(onda, reserva, mar)
            cruzar.compara(p, mar, alternativas, le("alcance.json"), le("praias.json"))
        except (fontes.FonteFora, ValueError, TypeError, KeyError, IndexError, ArithmeticError) as e:
            print(f"::warning::Comparação de modelos indisponível: {e}")
    cameras(p)
    saida = RAIZ / "site/dados/previsao.json"
    saida.parent.mkdir(parents=True, exist_ok=True)
    saida.write_text(json.dumps(p, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    hist = RAIZ / "dados/historico" / f"{p['dias'][0]['data']}.json"
    hist.parent.mkdir(parents=True, exist_ok=True)
    hist.write_text(json.dumps(resumo_historico(p), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return p
