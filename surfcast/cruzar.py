"""Compara alturas na quebra depois da física de cada pico, sem contar rotas como modelos."""
from statistics import median

from . import fontes as f, texto
from .onda import Alcance, na_praia

CHAVES = {f.MFWAM: "mfwam", f.GFS: "gfs", f.GWAM: "gwam"}


def na_hora(pm, i, alcance, prof, fator):
    def valor(v):
        return v[i] if i is not None and i < len(v) else None

    trens = [{"h": valor(x["h"]), "t": valor(x["t"]), "dir": valor(x["dir"]),
              "tp_fonte": valor(x.get("tp", [])), "id": j} for j, x in enumerate(pm["trens"])]
    if not any(x["h"] is not None for x in trens):
        return {"hb": None, "tp": None, "dir": None, "trens": []}
    return na_praia(trens, valor(pm["periodo"]), alcance, pm.get("prof") or prof, fator)


def painel(centimetros, fatia):
    """Os seis candidatos só competem em horários com os três modelos válidos."""
    if not all(k in centimetros for k in CHAVES.values()):
        return None
    dados = {k: [] for k in (*CHAVES.values(), "media", "mediana", "mix")}
    for trio in zip(*(centimetros[k][fatia] for k in CHAVES.values())):
        if None in trio:
            for v in dados.values():
                v.append(None)
            continue
        for k, h in zip(CHAVES.values(), trio):
            dados[k].append(h / 100)
        dados["media"].append(round(sum(trio) / 3) / 100)
        dados["mediana"].append(median(trio) / 100)
        # Pesos ajustados com altímetro até agosto de 2026. A validar na quebra.
        dados["mix"].append(round((4 * trio[0] + trio[1]) / 5) / 100)
    return dados if any(v is not None for v in dados["media"]) else None


def divergem(cm, inicio, fim):
    """Dois ou mais degraus na régua do surfista em pelo menos metade da janela."""
    def faixa(h):
        return next(i for i, (teto, _) in enumerate(texto.CORPO) if h/100 < teto)
    grandes = 0
    for i in range(inicio, fim + 1):
        alturas = [serie[i] for serie in cm.values() if serie[i] is not None]
        if len(alturas) >= 2 and faixa(max(alturas)) - faixa(min(alturas)) >= 2:
            grandes += 1
    return 2 * grandes >= fim - inicio + 1


def compara(p, mar, alternativas, alc, cfg):
    if mar.get("velho") or not alternativas:
        return
    indices = {t: i for i, t in enumerate(mar["horas"])}
    horas = [indices.get(f"{d['data']}T{h:02}:00") for d in p["dias"] for h in range(p["primeira"], p["ultima"] + 1)]
    n = p["ultima"] - p["primeira"] + 1
    fator = {c["id"]: c.get("fator", 1) for c in cfg["praias"]}
    amanha, leituras = {}, {}
    for x in p["praias"]:
        k = x["no"]
        base = mar["pontos"][k].get("modelo", f.MFWAM)
        if base not in CHAVES:
            continue
        a = alc["praias"][x["id"]]
        alcance = Alcance(alc["periodos"], a["tabela"])
        # No ES a série publicada pode ser o conjunto. O placar mantém o MFWAM puro.
        cm = dict(x.get("modelos_cm", {}))
        if CHAVES[base] not in cm:
            cm[CHAVES[base]] = [round(100*h) if h is not None and 0 <= h < 9 else None for h in x["hb"]]
        for modelo, pontos in alternativas.items():
            if modelo == base or not pontos[k]:
                continue
            pm = pontos[k]
            alturas = [na_hora(pm, i, alcance, a["prof_ponto"], fator[x["id"]])["hb"] for i in horas]
            cm[CHAVES[modelo]] = [round(100*round(h, 2)) if h is not None and 0 <= h < 9 else None for h in alturas]
        if len(cm) < 2:
            continue
        leituras[x["id"]] = cm
        grupo = painel(cm, slice(n, 2*n))
        if grupo and not p["vento"]["velho"]:
            amanha[x["id"]] = grupo
    # Só anexa ao fim, sem mudar a nota, a janela, o envio de alertas ou a seleção de fonte.
    for x in p["praias"]:
        if x["id"] in leituras:
            x["modelos_cm"] = leituras[x["id"]]
    if amanha:
        p["comparacao"] = {"data": p["dias"][1]["data"], "praias": amanha}
    # A semana mostra a confiança da região. Conferir a janela que o site recomenda.
    por_id = {x["id"]: x for x in p["praias"]}
    for regiao in p.get("regioes", []):
        for d, dia in enumerate(regiao["dias"]):
            k = dia["melhor"]
            if dia["confianca"] != "alta" or k not in leituras:
                continue
            janela = por_id[k]["dias"][d]
            base = d*n - p["primeira"]
            if divergem(leituras[k], base + janela["ini"], base + janela["fim"]):
                dia["confianca"] = "média"
    print(f"  modelos: {len(leituras)} praias com comparação, {len(amanha)} com trio pra amanhã")
