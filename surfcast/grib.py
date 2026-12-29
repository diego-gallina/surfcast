"""Recorte GFS-Wave 0,25° do NOMADS. Só GRIB2 regular com empacotamento simples.

Tabelas do NCEP: https://www.nco.ncep.noaa.gov/pmb/docs/grib2/grib2_doc/
Se mudar o formato, descarta a resposta em vez de trocar horários ou coordenadas.
"""
from __future__ import annotations

import math
import struct
from datetime import datetime, timedelta, timezone

# Seção 4, tabela 4.2 por disciplina e categoria. SWELL vem separado por sequência.
_ONDAS = {3: "HTSGW", 4: "WVDIR", 5: "WVHGT", 6: "WVPER", 7: "SWDIR", 8: "SWELL",
          9: "SWPER", 10: "DIRPW", 11: "PERPW"}
_VENTO = {0: "WDIR", 1: "WIND"}
_SWELL = {"SWDIR", "SWELL", "SWPER"}
_CAMPOS = (set(_ONDAS.values()) - _SWELL) | set(_VENTO.values()) | {
    f"{nome}{n}" for nome in _SWELL for n in (1, 2)}


def _sinal(n: int, bits: int) -> int:
    """No GRIB, um bit de sinal e os demais de magnitude."""
    sinal = 1 << (bits - 1)
    return -(n - sinal) if n & sinal else n


def _mensagens(bruto: bytes):
    i = 0
    while i < len(bruto):
        if i + 16 > len(bruto) or bruto[i:i+4] != b"GRIB" or bruto[i+7] != 2:
            raise ValueError("Cabeçalho GRIB2 inválido")
        fim = i + int.from_bytes(bruto[i+8:i+16], "big")
        if fim > len(bruto) or fim < i + 20 or bruto[fim-4:fim] != b"7777":
            raise ValueError("Mensagem GRIB2 truncada")
        j = i + 16
        secoes = {}
        for numero, minimo in ((1, 21), (3, 72), (4, 34), (5, 21), (6, 6), (7, 5)):
            n = int.from_bytes(bruto[j:j+4], "big")
            if n < minimo or j + n > fim - 4 or bruto[j+4] != numero:
                raise ValueError(f"Seção {numero} inválida no GRIB2")
            secoes[numero] = bruto[j:j+n]
            j += n
        if j != fim - 4:
            raise ValueError("Seções extras no GRIB2")
        yield bruto[i+6], secoes
        i = fim


def _pontos(g: bytes) -> list[tuple[float, float]]:
    """Grade 3.0 em milionésimos de grau. O filtro arredonda a origem em alguns metros."""
    nx, ny, angulo = struct.unpack_from(">III", g, 30)
    if (g[12:14] != b"\0\0" or angulo or g[71] not in (0, 64) or not 0 < nx * ny <= 50_000
            or nx * ny != int.from_bytes(g[6:10], "big")):
        raise ValueError("Grade GRIB2 inesperada")
    lat, lon, final_lat, final_lon, dx, dy = struct.unpack_from(">IIxIIII", g, 46)
    lat, final_lat = _sinal(lat, 32), _sinal(final_lat, 32)
    if dx != 250_000 or dy != 250_000:
        raise ValueError("Passo diferente de 0,25 grau")
    if g[71] == 0:
        dy = -dy
    if (abs(lat + (ny - 1) * dy - final_lat) > 40 or abs(lon + (nx - 1) * dx - final_lon) > 40
            or max(abs(lat), abs(final_lat)) > 90_000_000 or final_lon > 360_000_000):
        raise ValueError("Extremos da grade GRIB2 incoerentes")
    return [(round((lat + j * dy) / 1e6, 4), round(((lon + i * dx) / 1e6 + 180) % 360 - 180, 4))
            for j in range(ny) for i in range(nx)]


def _valores(s: dict, tamanho: int) -> list[float | None]:
    """Tabela 5.0. A máscara da seção 6 muda de um trem de onda pro outro."""
    n, modo, base, e, d, bits = struct.unpack_from(">IHfHHB", s[5], 5)
    e, d = _sinal(e, 16), _sinal(d, 16)
    if modo or bits > 32 or max(abs(e), abs(d)) > 64 or not math.isfinite(base):
        raise ValueError("Empacotamento GRIB2 inesperado")
    indicador, mascara, dados = s[6][5], s[6][6:], s[7][5:]
    if indicador == 0 and len(mascara) == (tamanho + 7) // 8:
        indices = [i for i in range(tamanho) if mascara[i // 8] & (128 >> (i % 8))]
    elif indicador == 255 and not mascara:
        indices = range(tamanho)
    else:
        raise ValueError("Máscara GRIB2 inválida")
    if n != len(indices) or len(dados) != (n * bits + 7) // 8:
        raise ValueError("Quantidade de valores GRIB2 incoerente")
    resultado = [None] * tamanho
    escala, decimal, limite = 2.0 ** e, 10.0 ** d, (1 << bits) - 1
    for k, i in enumerate(indices):
        fim = (k + 1) * bits
        bloco = int.from_bytes(dados[k * bits // 8:(fim + 7) // 8], "big")
        valor = (bloco >> (-fim % 8)) & limite
        resultado[i] = (base + valor * escala) / decimal
    return resultado


def decodifica(bruto: bytes, valido: datetime, ciclo: datetime | None = None) -> dict[tuple[float, float], dict[str, float | None]]:
    """Células de mar no horário pedido. Alturas em m, períodos em s e WIND em m/s."""
    if valido.utcoffset() is None:
        raise ValueError("Informe o fuso do horário pedido")
    campos, grade, pontos, rodada = {}, None, [], ciclo
    for disciplina, s in _mensagens(bruto):
        p = s[4]
        if s[1][5:7] != b"\x00\x07" or p[7:9] != b"\0\0" or p[17] != 1:
            raise ValueError("Produto GRIB2 inesperado")
        inicio = datetime(*struct.unpack_from(">H5B", s[1], 12), tzinfo=timezone.utc)
        horas = int.from_bytes(p[18:22], "big")
        if (rodada and inicio != rodada) or horas > 384 or valido - inicio != timedelta(hours=horas):
            raise ValueError("Horário ou rodada diferente do pedido")
        rodada = inicio
        if grade is None:
            grade = s[3]
            pontos = _pontos(grade)
        elif grade != s[3]:
            raise ValueError("Grades misturadas no GRIB2")
        tabela = {(10, 0): _ONDAS, (0, 2): _VENTO}.get((disciplina, p[9]), {})
        nome = tabela.get(p[10])
        if not nome:  # UGRD e VGRD são redundantes com WIND e WDIR.
            continue
        if nome in _SWELL:
            ordem = int.from_bytes(p[24:28], "big")
            if p[22:24] != b"\xf1\x00" or ordem not in (1, 2, 3):
                raise ValueError("Sequência de swell inválida")
            nome += str(ordem)
        elif p[22] != 1:
            raise ValueError("Nível diferente da superfície")
        if nome in campos:
            raise ValueError(f"Campo repetido no GRIB2: {nome}")
        campos[nome] = _valores(s, len(pontos))
    if not _CAMPOS.issubset(campos) or len(campos) not in (len(_CAMPOS), len(_CAMPOS) + 3):
        raise ValueError("Faltam campos de onda ou vento no GRIB2")
    mar = {p: {nome: coluna[i] for nome, coluna in campos.items()}
           for i, p in enumerate(pontos) if campos["HTSGW"][i] is not None}
    if not mar:
        raise ValueError("Recorte GRIB2 sem ondas")
    return mar
