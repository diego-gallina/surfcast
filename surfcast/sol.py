"""Nascer e pôr do sol, e fase da lua, sem depender de API."""
from __future__ import annotations

import math
from datetime import date, datetime, timedelta, timezone

from .mare import astros

LUAS = ["nova", "crescente", "quarto crescente", "crescente", "cheia", "minguante", "quarto minguante", "minguante"]


def nasce_poe(dia: date, lat: float, lon: float) -> tuple[datetime, datetime]:
    """Horários em UTC, pelas fórmulas da NOAA (erro de até um minuto nesta latitude)."""
    n = (dia - date(2000, 1, 1)).days + 0.5 - lon / 360
    M = math.radians((357.5291 + 0.98560028 * n) % 360)
    C = 1.9148 * math.sin(M) + 0.02 * math.sin(2 * M) + 0.0003 * math.sin(3 * M)
    lam = math.radians((math.degrees(M) + C + 180 + 102.9372) % 360)
    transito = n + 0.0053 * math.sin(M) - 0.0069 * math.sin(2 * lam)
    dec = math.asin(math.sin(lam) * math.sin(math.radians(23.4397)))
    f = math.radians(lat)
    w = math.degrees(math.acos((math.sin(math.radians(-0.833)) - math.sin(f) * math.sin(dec)) / (math.cos(f) * math.cos(dec))))
    base = datetime(2000, 1, 1, tzinfo=timezone.utc)
    hora = lambda x: base + timedelta(days=x)  # noqa: E731
    return hora(transito - w / 360), hora(transito + w / 360)


def lua(t: datetime) -> dict:
    """Fase pela elongação média da Lua. Nas fases nova e cheia a maré é de maior amplitude."""
    _, s, h, *_ = astros(t)
    e = (s - h) % 360
    i = int((e + 22.5) // 45) % 8
    return {"fase": LUAS[i], "sizigia": i in (0, 4)}
