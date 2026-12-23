"""python -m surfcast: gera a previsão e mostra um resumo no terminal."""
from .gerar import principal

p = principal()
print(f"gerado em {p['gerado_em']}  |  ondas: MFWAM, rodada {p['ondas']['rodada']}  |  vento: {p['vento']['fonte']}")
for d, dia in enumerate(p["dias"]):
    q = ["Hoje", "Amanhã", dia["semana"].capitalize()][min(d, 2)]
    print(f"\n{dia['data']} ({dia['semana']})")
    for g in p["regioes"]:
        print(f"  {g['nome']:22} {g['dias'][d]['manchete'].replace('{quando}', q)}  (confiança {g['dias'][d]['confianca']})")
    if d == 0:
        for x in p["praias"]:
            j = x["dias"][d]
            if j:
                print(f"     {x['nome']:20} {j['nota']:4}  {j['ini']:02}h-{j['fim']:02}h  {j['texto']}")
