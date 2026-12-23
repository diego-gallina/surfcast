"""Maré por soma de componentes harmônicas.

As constantes (amplitude e fase de cada componente) ficam em dados/mares/ e foram ajustadas por
ferramentas/ajusta_mare.py às tábuas oficiais da Marinha para Barra do Riacho, Tubarão, Ubu e
Santos. Com elas o nível sai para qualquer minuto de qualquer ano, sem depender de API nem de
baixar a tábua do ano seguinte.

Longe de um porto com tábua, a maré é a do porto mais próximo com um fator de amplitude e um
atraso, medidos entre os dois lugares no modelo de nível do mar (SMOC). No extremo norte do ES ela
é quase o dobro da de Aracruz.

As alturas são sobre o nível de redução, o mesmo "zero" da tábua da Marinha.
"""
from __future__ import annotations

import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path

J2000 = datetime(2000, 1, 1, 12, tzinfo=timezone.utc)

# Números de Doodson de cada componente: (tau, s, h, p, N', p1). Definem a velocidade de cada uma.
COMPONENTES = {
    "SA": (0, 0, 1, 0, 0, -1), "SSA": (0, 0, 2, 0, 0, 0), "MM": (0, 1, 0, -1, 0, 0),
    "MSF": (0, 2, -2, 0, 0, 0), "MF": (0, 2, 0, 0, 0, 0),
    "Q1": (1, -2, 0, 1, 0, 0), "O1": (1, -1, 0, 0, 0, 0), "M1": (1, 0, 0, 1, 0, 0),
    "P1": (1, 1, -2, 0, 0, 0), "K1": (1, 1, 0, 0, 0, 0), "J1": (1, 2, 0, -1, 0, 0),
    "OO1": (1, 3, 0, 0, 0, 0),
    "2N2": (2, -2, 0, 2, 0, 0), "MU2": (2, -2, 2, 0, 0, 0), "N2": (2, -1, 0, 1, 0, 0),
    "NU2": (2, -1, 2, -1, 0, 0), "M2": (2, 0, 0, 0, 0, 0), "LDA2": (2, 1, -2, 1, 0, 0),
    "L2": (2, 1, 0, -1, 0, 0), "T2": (2, 2, -3, 0, 0, 1), "S2": (2, 2, -2, 0, 0, 0),
    "K2": (2, 2, 0, 0, 0, 0),
    "M3": (3, 0, 0, 0, 0, 0), "MK3": (3, 1, 0, 0, 0, 0), "SK3": (3, 3, -2, 0, 0, 0),
    "MN4": (4, -1, 0, 1, 0, 0), "M4": (4, 0, 0, 0, 0, 0), "MS4": (4, 2, -2, 0, 0, 0),
    "S4": (4, 4, -4, 0, 0, 0), "M6": (6, 0, 0, 0, 0, 0), "2MS6": (6, 2, -2, 0, 0, 0),
}


def astros(t: datetime) -> tuple[float, float, float, float, float, float]:
    """Longitudes médias, em graus: tempo lunar, lua, sol, perigeu, nodo lunar e periélio."""
    seg = (t - J2000).total_seconds()
    T = seg / 86400 / 36525
    s = 218.3164477 + 481267.88123421 * T
    h = 280.4664567 + 36000.76982779 * T
    p = 83.3532465 + 4069.0137287 * T
    N = 125.0445479 - 1934.1362891 * T
    p1 = 282.93734 + 1.71946 * T
    horas = (seg / 3600 + 12) % 24
    return 15 * horas + h - s, s, h, p, N, p1


def nodal(nome: str, N: float) -> tuple[float, float]:
    """Correção do ciclo de 18,6 anos da Lua: (fator de amplitude, desvio de fase em graus)."""
    c, s = math.cos(math.radians(N)), math.sin(math.radians(N))
    m2, k1 = (1 - 0.037 * c, -2.1 * s), (1.006 + 0.115 * c, -8.9 * s)
    if nome in ("M2", "N2", "2N2", "MU2", "NU2", "LDA2", "MS4", "2MS6_"):
        return m2
    if nome in ("M4", "MN4", "2MS6"):
        return m2[0] ** 2, 2 * m2[1]
    if nome == "M6":
        return m2[0] ** 3, 3 * m2[1]
    if nome == "M3":
        return m2[0] ** 1.5, 1.5 * m2[1]
    if nome == "MK3":
        return m2[0] * k1[0], m2[1] + k1[1]
    if nome in ("K1", "SK3"):
        return k1
    if nome in ("O1", "Q1"):
        return 1.009 + 0.187 * c, 10.8 * s
    if nome == "J1":
        return 1.013 + 0.168 * c, -12.9 * s
    if nome == "OO1":
        return 1.103 + 0.650 * c, -36.7 * s
    if nome == "K2":
        return 1.024 + 0.286 * c, -17.7 * s
    if nome == "MF":
        return 1.043 + 0.414 * c, -23.7 * s
    if nome == "MM":
        return 1 - 0.130 * c, 0.0
    return 1.0, 0.0


def velocidade(nome: str) -> float:
    """Graus por hora da componente."""
    a, b = astros(J2000), astros(J2000 + timedelta(hours=1000))
    return sum(k * (y - x) for k, x, y in zip(COMPONENTES[nome], _continuo(a), _continuo(b, 1000))) / 1000


def _continuo(a, horas: int = 0):
    """O tempo lunar volta a zero a cada dia; aqui ele segue contando, para medir velocidade."""
    return (a[0] + 360 * (horas // 24) + (360 if horas % 24 >= 12 else 0),) + a[1:]


def argumento(nome: str, t: datetime) -> tuple[float, float]:
    """(fator nodal, argumento em radianos) da componente no instante t."""
    a = astros(t)
    f, u = nodal(nome, a[4])
    return f, math.radians(sum(k * x for k, x in zip(COMPONENTES[nome], a)) + u)


class Mare:
    def __init__(self, constantes: dict, fator: float = 1.0, atraso_min: float = 0.0):
        self.medio, self.fator, self.atraso = constantes["nivel_medio"], fator, timedelta(minutes=atraso_min)
        self.partes = [(n, c["amplitude"], math.radians(c["fase"])) for n, c in constantes["componentes"].items()]

    @classmethod
    def carrega(cls, arquivo: Path, fator: float = 1.0, atraso_min: float = 0.0) -> "Mare":
        return cls(json.loads(Path(arquivo).read_text(encoding="utf-8")), fator, atraso_min)

    def nivel(self, t: datetime) -> float:
        """Altura em metros sobre o nível de redução."""
        z, t = self.medio, t - self.atraso
        for nome, amp, fase in self.partes:
            f, v = argumento(nome, t)
            z += f * amp * math.cos(v - fase)
        return z * self.fator

    def extremos(self, ini: datetime, fim: datetime) -> list[dict]:
        """Preamares e baixa-mares entre dois instantes, com o horário ao minuto."""
        passo = timedelta(minutes=10)
        ts = [ini - passo]
        while ts[-1] <= fim + passo:
            ts.append(ts[-1] + passo)
        z = [self.nivel(t) for t in ts]
        fora = []
        for i in range(1, len(ts) - 1):
            alta, baixa = z[i - 1] < z[i] >= z[i + 1], z[i - 1] > z[i] <= z[i + 1]
            if not (alta or baixa):
                continue
            curva = z[i - 1] - 2 * z[i] + z[i + 1]
            d = 0.0 if curva == 0 else (z[i - 1] - z[i + 1]) / (2 * curva)
            t = ts[i] + passo * d
            t = (t + timedelta(seconds=30)).replace(second=0, microsecond=0)
            if ini <= t <= fim:
                fora.append({"hora": t, "altura": round(self.nivel(t), 2), "tipo": "alta" if alta else "baixa"})
        return fora
