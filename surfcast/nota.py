"""Nota de 0 a 10 para cada hora em cada praia, aberta em parcelas que somam.

A régua é a do sul do Espírito Santo, não a da Califórnia: as curvas foram ajustadas para que,
em cinco anos de ondas reconstituídas e três de vento medido na boia ES-1, "bom" seja comum o
bastante para planejar a semana e "clássico" aconteça poucos dias por ano
(ferramentas/confere_boia.py mostra a distribuição).
"""
from __future__ import annotations

import math

PESOS = {"tamanho": 4.0, "periodo": 3.0, "vento": 3.0, "mare": 1.0}
ROTULOS = [(2, "Sem onda"), (4, "Fraco"), (6, "Dá para brincar"), (7.5, "Bom"), (9, "Muito bom"), (10.1, "Clássico")]


def curva(x: float, pontos: list[tuple[float, float]]) -> float:
    if x <= pontos[0][0]:
        return pontos[0][1]
    for (a, u), (b, v) in zip(pontos, pontos[1:]):
        if x <= b:
            return u + (v - u) * (x - a) / (b - a)
    return pontos[-1][1]


def angulo(a: float, b: float) -> float:
    """Menor diferença entre dois rumos, de 0 a 180."""
    return abs((a - b + 180) % 360 - 180)


def tamanho(hb: float) -> float:
    return curva(hb, [(0.3, 0), (0.6, 0.2), (0.9, 0.4), (1.2, 0.62), (1.5, 0.86), (1.8, 1), (2.4, 1), (3, 0.6), (3.6, 0.3)])


def periodo(tp: float) -> float:
    return curva(tp, [(5.5, 0), (7, 0.18), (8.5, 0.38), (10, 0.64), (12, 0.92), (13, 1)])


def vento(kmh: float, de_onde: float, olha: float) -> tuple[float, str]:
    """(qualidade de 0 a 1, nome do vento). 180 graus do rumo da praia é terral; 0 é maral."""
    d = angulo(de_onde, olha)
    # quanto do vento mexe a face da onda: tudo no maral, metade de lado, quase nada no terral
    atrito = curva(d, [(0, 1), (45, 0.95), (90, 0.6), (120, 0.3), (150, 0.12), (180, 0.1)])
    q = 1 / (1 + (kmh * atrito / 13) ** 2.2)
    if d >= 120 and kmh > 30:
        q *= curva(kmh, [(30, 1), (50, 0.55)])  # terral forte segura a entrada na onda
    nome = "calmo" if kmh < 7 else "terral" if d >= 135 else "terral de lado" if d >= 105 else "lateral" if d >= 70 else "maral de lado" if d >= 35 else "maral"
    return q, nome


def mare(nivel: float, enchendo: bool, gosto: dict | None, faixa=(0.0, 1.6)) -> float | None:
    """1 na maré que o pico pede, caindo com a distância. None quando ninguém documentou a preferência."""
    if not gosto:
        return None
    x = (nivel - faixa[0]) / (faixa[1] - faixa[0])
    q = curva(abs(x - gosto["centro"]), [(0.15, 1), (0.6, 0.2)])
    if gosto.get("enchendo") is not None and gosto["enchendo"] != enchendo:
        q *= 0.75
    return q


def avalia(hb: float, tp: float | None, kmh: float | None, de_onde: float | None, olha: float, q_mare: float | None) -> dict:
    """Parcelas e total. Sem vento conhecido a hora não recebe nota."""
    if tp is None or kmh is None or de_onde is None:
        return {"nota": None}
    qv, nome = vento(kmh, de_onde, olha)
    q = {"tamanho": tamanho(hb), "periodo": periodo(tp), "vento": qv}
    if q_mare is not None:
        q["mare"] = q_mare
    peso = sum(PESOS[k] for k in q)
    partes = {k: 10 * PESOS[k] / peso * v for k, v in q.items()}
    maximo = {k: 10 * PESOS[k] / peso for k in q}
    nota, teto = sum(partes.values()), None
    # sem onda não há vento nem maré que salve, e vice-versa
    if hb < 0.6:
        teto = (curva(hb, [(0.3, 1), (0.6, 4.5)]), "onda pequena demais")
    if hb > 3 and (teto is None or teto[0] > 5):
        teto = (5.0, "grande demais para a praia")
    if qv < 0.35:
        t = curva(qv, [(0.05, 2.5), (0.35, 5.5)])
        if teto is None or t < teto[0]:
            teto = (t, "vento estraga a onda")
    if teto and nota > teto[0]:
        nota = teto[0]
    else:
        teto = None
    return {"nota": round(nota, 1), "partes": {k: round(v, 1) for k, v in partes.items()}, "maximo": {k: round(v, 1) for k, v in maximo.items()},
            "vento": nome, "teto": teto[1] if teto else None}


def rotulo(nota: float | None) -> str:
    return "Sem dados" if nota is None else next(r for lim, r in ROTULOS if nota < lim)
