"""Ajusta as constantes harmônicas à tábua de marés da Marinha e mede o erro em meses não usados.

Uso: python ferramentas/ajusta_mare.py tabua.pdf dados/mares/nome.json
tabua.pdf é a tábua anual de um porto, baixada do Centro de Hidrografia da Marinha.

Cada maré da tábua dá duas equações: o nível naquele minuto é a altura publicada, e a
inclinação da curva ali é zero (é um pico ou um vale). Isso basta para achar as componentes
por mínimos quadrados, sem precisar do registro contínuo do marégrafo.
"""
import json
import math
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from le_tabua import le  # noqa: E402
from surfcast.mare import COMPONENTES, Mare, argumento, velocidade  # noqa: E402

LOCAL = timezone(timedelta(hours=-3))
SIGMA_Z, SIGMA_T = 0.006, 1 / 60  # arredondamento da tábua: centímetro e minuto


def matriz(tempos, nomes, vel):
    L, D = np.zeros((len(tempos), 1 + 2 * len(nomes))), np.zeros((len(tempos), 1 + 2 * len(nomes)))
    L[:, 0] = 1
    for i, t in enumerate(tempos):
        for k, n in enumerate(nomes):
            f, v = argumento(n, t)
            w = math.radians(vel[n])
            L[i, 1 + 2 * k:3 + 2 * k] = f * math.cos(v), f * math.sin(v)
            D[i, 1 + 2 * k:3 + 2 * k] = -w * f * math.sin(v), w * f * math.cos(v)
    return L, D


def ajusta(tabua, nomes):
    t = [x[0] for x in tabua]
    z = np.array([x[1] for x in tabua])
    vel = {n: velocidade(n) for n in nomes}
    L, D = matriz(t, nomes, vel)
    peso = 1 / (0.13 * SIGMA_T)  # curvatura típica no pico, m/h², vezes o erro de um minuto
    # uma pitada de regularização segura as componentes que o ano não separa bem
    R = np.eye(L.shape[1]) * 0.5
    R[0, 0] = 0
    A = np.vstack([L / SIGMA_Z, D * peso, R])
    b = np.concatenate([z / SIGMA_Z, np.zeros(len(t)), np.zeros(L.shape[1])])
    x = np.linalg.lstsq(A, b, rcond=None)[0]
    comp = {}
    for k, n in enumerate(nomes):
        a, c = x[1 + 2 * k], x[2 + 2 * k]
        comp[n] = {"amplitude": round(float(math.hypot(a, c)), 5), "fase": round(math.degrees(math.atan2(c, a)) % 360, 3)}
    return {"nivel_medio": round(float(x[0]), 4), "componentes": comp}


def erro(constantes, tabua):
    m, dt, dz = Mare(constantes), [], []
    for t, z in tabua:
        e = [x for x in m.extremos(t - timedelta(hours=2.5), t + timedelta(hours=2.5))]
        if not e:
            continue
        p = min(e, key=lambda x: abs(x["hora"] - t))
        dt.append((p["hora"] - t).total_seconds() / 60)
        dz.append(m.nivel(t) - z)
    a = np.abs
    return {"mares": len(tabua), "achadas": len(dt), "erro_min": round(float(a(dt).mean()), 1),
            "p95_min": round(float(np.percentile(a(dt), 95)), 1), "max_min": round(float(a(dt).max()), 1),
            "erro_m": round(float(a(dz).mean()), 3), "max_m": round(float(a(dz).max()), 3)}


if __name__ == "__main__":
    estacao, _, bruto, (lat, lon) = le(sys.argv[1])
    print(estacao, f"({len(bruto)} marés)")
    tab = [(datetime.fromisoformat(t).replace(tzinfo=LOCAL), z) for t, z in bruto]
    nomes = list(COMPONENTES)
    # prova honesta: ajusta sem três meses espalhados e mede só neles
    teste = {3, 7, 12}
    treino = [x for x in tab if x[0].month not in teste]
    prova = [x for x in tab if x[0].month in teste]
    c = ajusta(treino, nomes)
    print("meses fora do ajuste (mar, jul, dez):", v := erro(c, prova))
    final = ajusta(tab, nomes)
    print("ano inteiro:", erro(final, tab))
    final = {"estacao": estacao, "lat": lat, "lon": lon,
             "origem": f"Ajuste harmônico à Tábua das Marés {bruto[0][0][:4]} da Marinha do Brasil (CHM)", "prova": v, **final}
    for n, k in sorted(final["componentes"].items(), key=lambda x: -x[1]["amplitude"])[:12]:
        print(f"  {n:5} {k['amplitude']:.4f} m  {k['fase']:6.1f}°")
    if len(sys.argv) > 2:
        Path(sys.argv[2]).write_text(json.dumps(final, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
