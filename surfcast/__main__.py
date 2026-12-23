"""python -m surfcast: gera a previsão e mostra um resumo no terminal."""
from .gerar import principal

p = principal()
print(f"gerado em {p['gerado_em']}  |  ondas: {p['ondas']['fonte']}, rodada {p['ondas']['rodada']}  |  vento: {p['vento']['fonte']}")
for d, dia in enumerate(p["dias"]):
    print(f"\n{dia['data']} ({dia['semana']}), confiança {dia['confianca']}: {dia['manchete'].replace('{quando}', ['Hoje', 'Amanhã', dia['semana'].capitalize()][min(d, 2)])}")
    for x in p["praias"]:
        j = x["dias"][d]
        if j:
            print(f"  {x['nome']:12} {j['nota']:4}  {j['ini']:02}h-{j['fim']:02}h  {j['texto']}")
