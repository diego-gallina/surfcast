"""Mensagens pequenas e sintéticas no mesmo formato do recorte do NOMADS."""
import struct
from datetime import datetime, timedelta, timezone

import pytest

from surfcast.grib import decodifica

# Previsão da virada do ano, 18 UTC + 6 h, hora de Brasília.
VALIDO = datetime(2026, 12, 31, 21, tzinfo=timezone(timedelta(hours=-3)))


def secao(n, corpo):
    return struct.pack(">IB", len(corpo) + 5, n) + corpo


def mensagem(numero, ordem=0, *, hora=6, modo=0, mascara=0b10110100, varredura=64):
    vento = numero in (0, 1)
    origem = struct.pack(">HHBBBH7B", 7, 0, 2, 1, 1, 2026, 12, 31, 18, 0, 0, 0, 1)
    # Duas linhas, três colunas. Longitude 313,750013° no arquivo vira -46,25°.
    grade = struct.pack(">BIBBH", 0, 6, 0, 0, 0) + bytes(16)
    lat = 0x80000000 + 24_000_000
    grade += struct.pack(">6IB4IB", 3, 2, 0, 0, lat, 313_750_013, 48,
                         lat - 250_000, 314_250_014, 250_000, 250_000, varredura)
    produto = struct.pack(">HHBB6xBIBBIB5x", 0, 0, 2 if vento else 0, numero, 1, hora,
                          241 if ordem else 1, 0, ordem or 1, 255)
    if mascara is None:  # Sem máscara, campo constante, zero bits por valor.
        formato = struct.pack(">IHfHHBB", 6, modo, 140, 0, 1, 0, 0)
        mapa, dados = b"\xff", b""
    else:
        # Valores de dez bits que cruzam limites de byte. Base 10, E = -1, D = 2.
        formato = struct.pack(">IHfHHBB", 4, modo, 10, 0x8001, 2, 10, 0)
        mapa = bytes([0, mascara])
        dados = ((130 << 30) | (200 << 20) | (410 << 10) | 620).to_bytes(5, "big")
    corpo = (secao(1, origem) + secao(3, grade) + secao(4, produto) + secao(5, formato)
             + secao(6, mapa) + secao(7, dados) + b"7777")
    return struct.pack(">4s2xBBQ", b"GRIB", 0 if vento else 10, 2, 16 + len(corpo)) + corpo


def lote(trens=2, **opcoes):
    return (mensagem(3, **opcoes) + mensagem(0, mascara=None)
            + b"".join(mensagem(n, mascara=0b11110000) for n in (1, 4, 5, 6, 10, 11))
            + b"".join(mensagem(n, i) for n in (7, 8, 9) for i in range(1, trens + 1)))


def test_gfs_wave_posicao_hora_mascara_e_unidades():
    mar = decodifica(lote(), VALIDO)
    assert set(mar) == {(-24, -46.25), (-24, -45.75), (-23.75, -46.25), (-23.75, -45.75)}
    assert mar[-24, -46.25]["HTSGW"] == .75
    assert mar[-24, -45.75]["HTSGW"] == 1.1
    assert mar[-23.75, -46.25]["SWELL2"] == 2.15
    assert mar[-23.75, -45.75]["DIRPW"] is None
    assert mar[-23.75, -45.75]["WDIR"] == 14
    assert set(mar[-24, -46.25]) == {"HTSGW", "PERPW", "DIRPW", "WVHGT", "WVPER", "WVDIR",
                                    "SWELL1", "SWPER1", "SWDIR1", "SWELL2", "SWPER2", "SWDIR2",
                                    "WIND", "WDIR"}


def test_gfs_wave_terceiro_swell_e_utc():
    mar = decodifica(lote(3), VALIDO.astimezone(timezone.utc))
    for nome in ("SWPER3", "SWELL3", "SWDIR3"):
        assert mar[-23.75, -45.75][nome] == 3.2


@pytest.mark.parametrize("invalido", [b"", b"<html>erro</html>", lote()[:-1], lote(1), lote() + mensagem(1),
                                      lote(hora=9), lote(modo=3), lote(mascara=0), lote(varredura=32)],
                         ids=["vazio", "html", "cortado", "sem-trens", "duplicado", "hora", "modo", "mapa", "grade"])
def test_gfs_wave_recusa_resposta_invalida(invalido):
    with pytest.raises(ValueError):
        decodifica(invalido, VALIDO)


def test_gfs_wave_nao_aceita_data_errada_nem_sem_fuso():
    for hora in (VALIDO + timedelta(days=1), VALIDO.replace(tzinfo=None)):
        with pytest.raises(ValueError):
            decodifica(lote(), hora)
