"""Boletim pra copiar no grupo. Sem envio automático."""
import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

ARQUIVO = Path(__file__).resolve().parents[1] / "site/dados/previsao.json"


def boletim(p, data, estado=None):
    dia = next((i for i, d in enumerate(p["dias"]) if d["data"] == data), None)
    if dia is None:
        raise ValueError("Sem previsão pra essa data. Confira a última rodada.")
    linhas = [f"🌊 Dá Pra Cair · {data[8:]}/{data[5:7]} · previsão"]
    praias = {x["id"]: x for x in p["praias"]}
    link = "https://surf.dgo.fi/"
    for uf, nome in [("ES", "ES"), ("SP", "Baixada")]:
        if estado and estado != uf:
            continue
        praia = praias.get(p["estados"][uf][dia].get("melhor"))
        j = praia and praia["dias"][dia]
        if not j:
            linhas.append(f"{nome} · sem janela confirmada")
            continue
        if estado:
            link += "#" + praia["id"]
        hora = f"{j['ini']}h" if j["ini"] == j["fim"] else f"{j['ini']}h–{j['fim']}h"
        nota = f"{j['nota']:.1f}".replace(".", ",")
        altura = f"{j['hb']:.1f}".replace(".", ",")
        linhas.append(f"{nome} · {praia['nome']} · {hora} · série até {altura} m · {j['vento']} · {nota}/10")
    velho = p["ondas"]["velho"] or p["vento"]["velho"]
    linhas.append("Parte dos dados é da rodada anterior." if velho else "Tá na areia? Conta como tá o mar.")
    return "\n".join([*linhas, link])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--uf", choices=["ES", "SP"])
    args = parser.parse_args()
    hoje = datetime.now(timezone(timedelta(hours=-3))).date().isoformat()
    try:
        print(boletim(json.loads(ARQUIVO.read_text(encoding="utf-8")), hoje, args.uf))
    except ValueError as erro:
        raise SystemExit(str(erro)) from erro
