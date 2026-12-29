"""Testes offline com falha de um ponto, de um modelo e do serviço inteiro."""
from datetime import datetime, timedelta, timezone

import pytest

from surfcast import fontes as f, gerar, nomads, rodada
from surfcast.onda import periodos_de_pico

AGORA = datetime(2026, 12, 29, 12, 30, tzinfo=f.LOCAL)
A, B = (-19.625, -39.7917), (-21.125, -40.875)
X, Y = (-19.75, -39.75), (-21.25, -40.75)
RESERVA = {A: {X: 32}, B: {Y: 20}}
CICLO = datetime(2026, 12, 29, 6, tzinfo=timezone.utc)


@pytest.fixture
def r():
    return rodada.Rodada(AGORA, 7, gerar.LARGO)


def resposta(q, horas):
    h = {c: [1.] * len(horas) for c in f.CAMPOS_MAR}
    h["time"] = horas
    return {"latitude": q[0], "longitude": q[1], "hourly": h}


def cai(*args, **kwargs):
    raise f.FonteFora("indisponível")


def test_preserva_mfwam_e_so_busca_o_ponto_faltante(monkeypatch, r):
    chamadas = []
    def busca(url, params, *args):
        m = params.get("models")
        if m == f.MFWAM:
            a, b = resposta(A, r.horas), resposta(B, r.horas)
            b["hourly"]["wave_height"] = [None] * 192
            return [a, b]
        if m == f.GFS:
            chamadas.append(params["latitude"])
            return resposta(Y, r.horas)
        return cai()
    monkeypatch.setattr(f, "busca", busca)
    monkeypatch.setattr(nomads, "baixa", lambda *a: pytest.fail("NOAA direta desnecessária"))
    mar = r.ondas([A, B], {}, RESERVA)
    assert chamadas == ["-21.2500"]
    assert mar["reserva"] and [p["modelo"] for p in mar["pontos"]] == [f.MFWAM, f.GFS]
    assert mar["pontos"][1]["prof"] == 20
    assert "rodada" not in mar


@pytest.mark.parametrize("erro", ["dia", "terra", "incompleto", "NaN", "sem_fim", "fora"])
def test_gwam_assume_se_gfs_nao_servir(monkeypatch, r, erro):
    def busca(url, params, *args):
        m = params["models"]
        if m == f.MFWAM:
            return cai()
        d = resposta(X, r.horas.copy())
        h = d["hourly"]
        if m == f.GFS:
            if erro == "dia":
                h["time"][0] = "2026-12-27T00:00"
            if erro == "terra":
                d["latitude"] += .25
            if erro == "incompleto":
                del h["swell_wave_period"]
            if erro == "NaN":
                h["wave_height"][8] = float("nan")
            if erro == "sem_fim":
                h["wave_height"][-48:] = [None] * 48
            if erro == "fora":
                return {"error": True}
        elif m == f.GWAM:
            h["swell_wave_peak_period"] = [9.] * 192
        return d
    monkeypatch.setattr(f, "busca", busca)
    mar = r.ondas([A], {}, RESERVA)
    assert mar["modelo"] == f.GWAM
    assert mar["pontos"][0]["trens"][0]["tp"][5] == 9.
    t = [{"h": .7, "t": 7, "tp_fonte": 9.}]
    periodos_de_pico(t, 7.)
    assert t[0]["tp"] == 9.


def test_sem_fontes_nao_grava_rodada_parcial(monkeypatch, tmp_path, r):
    monkeypatch.setattr(f, "busca", cai)
    monkeypatch.setattr(nomads, "baixa", cai)
    f.com_memoria("ondas", [lambda: {"fonte": "última boa"}], tmp_path, AGORA)
    mar, erros = f.com_memoria("ondas", [lambda: r.ondas([A, B], {}, RESERVA)], tmp_path, AGORA + timedelta(hours=5))
    assert mar["velho"] and mar["fonte"] == "última boa" and erros


def celula(rumo=359):
    return {"HTSGW": 1., "PERPW": 8., "DIRPW": rumo, "SWELL1": 1., "SWPER1": 8., "SWDIR1": rumo,
            "SWELL3": .15, "SWPER3": 12., "SWDIR3": 130.,
            "SWELL2": None, "SWPER2": None, "SWDIR2": None, "WVHGT": None, "WVPER": None, "WVDIR": None,
            "WIND": 5., "WDIR": rumo}


def test_noaa_sem_openmeteo_uma_rodada_para_ondas_vento_mapa(monkeypatch, r, tmp_path):
    locais = {tuple(q[:2]) for _, lista in gerar.le("grade_reserva.json") for q in lista}
    grade = {tuple(p): {tuple(q[:2]): q[2] for q in lista} for p, lista in gerar.le("grade_reserva.json")}
    onda, vento = gerar.pontos_de_busca()
    largo = [tuple(q) for q in gerar.le("largo.json")]
    locais.update(largo)
    locais.update(vento)
    chamadas, pausas = [], []
    def arquivo(ciclo, valido):
        assert ciclo == CICLO and valido.hour in (3, 6, 9, 12, 15, 18)
        chamadas.append(valido)
        return b"GRIB"
    def grade_falsa(bruto, valido, ciclo):
        return {q: celula(359 if valido.hour == 3 else 1) for q in locais}
    monkeypatch.setattr(f, "busca", cai)
    monkeypatch.setattr(nomads, "_arquivo", arquivo)
    monkeypatch.setattr(nomads.grib, "decodifica", grade_falsa)
    monkeypatch.setattr(nomads.time, "sleep", pausas.append)
    mar = r.ondas(onda, {}, grade)
    ar, _ = f.com_memoria("vento", r.ventos(vento), tmp_path, AGORA)
    mapa, _ = f.com_memoria("largo", r.mapas(largo, mar), tmp_path, AGORA)
    assert len(chamadas) == 42 and len(pausas) == 41 and min(pausas) >= 10
    assert chamadas[-1].date().isoformat() == "2027-01-04"
    assert mar["modelo"] == f.NOAA and mar["rodada"] == "2026-12-29T03:00-03:00"
    assert ar["pontos"][0]["kmh"][5] == 18
    assert 0 < ar["pontos"][0]["dir"][5] < 1 and 0 < mar["pontos"][0]["dir"][5] < 1
    p = gerar.monta(AGORA, mar, ar, mapa)
    gerar.confere(p)
    assert all(no["trens"][3][0][0] == .15 for no in p["nos"])
    assert all(len(praia["chega"]) == 4 for praia in p["praias"])
    assert all(all(n is not None for n in praia["nota"]) for praia in p["praias"])
    assert all(praia["fonte_ondas"] == f.FONTES[f.NOAA] for praia in p["praias"])
    assert all(d["confianca"] != "alta" for g in p["regioes"] for d in g["dias"])
    assert p["largo"]["fonte"] == p["vento"]["fonte"] == p["ondas"]["fonte"]
    assert len(p["largo"]["h"]) == 35


def test_nao_insiste_quando_nomads_limita(monkeypatch):
    tentativas = []
    def bloqueio(*args):
        tentativas.append(args)
        raise nomads.urllib.error.HTTPError("https://nomads.ncep.noaa.gov/", 429, "limite", {}, None)
    monkeypatch.setattr(nomads, "_arquivo", bloqueio)
    with pytest.raises(f.FonteFora):
        nomads.baixa(AGORA, 7)
    assert len(tentativas) == 1


def test_mapa_independente_sem_refazer_download_da_noaa(monkeypatch, r, tmp_path):
    monkeypatch.setattr(f, "mar_aberto", cai)
    monkeypatch.setattr(nomads, "baixa", lambda *a: pytest.fail("mapa não pede download direto"))
    with pytest.raises(f.FonteFora):
        f.com_memoria("largo", r.mapas([X], {}), tmp_path, AGORA)


def test_vento_sem_hoje_pede_reserva_e_aceita_horas_passadas_ausentes(monkeypatch, r, tmp_path):
    def dados(n, fonte):
        vento = {"kmh": [None]*n + [15.]*(192-n), "dir": [90.]*192}
        return {"horas": r.horas, "fonte": fonte, "pontos": [vento]}
    monkeypatch.setattr(f, "vento_openmeteo", lambda *a: dados(24, "incompleto"))
    monkeypatch.setattr(f, "vento_noruega", lambda *a: dados(12, "noruega"))
    ar, falhas = f.com_memoria("vento", r.ventos([X]), tmp_path, AGORA)
    assert falhas and ar["fonte"] == "noruega"


def test_resposta_de_rede_cortada_aciona_reservas(monkeypatch):
    from http.client import IncompleteRead
    def corta(*a, **kwargs):
        raise IncompleteRead(b"")
    monkeypatch.setattr(f.urllib.request, "urlopen", corta)
    with pytest.raises(f.FonteFora):
        f.busca(f.MARINHA, {}, tentativas=1)
    assert f.video_no_ar("teste") is None


def test_reservas_cobrem_todos_os_pontos_de_costa():
    grade = gerar.le("grade_reserva.json")
    assert [tuple(p) for p, _ in grade] == gerar.pontos_de_busca()[0]
    for _, lista in grade:
        assert lista and all(a*4 == int(a*4) and o*4 == int(o*4) and h > 6 for a, o, h in lista)


def test_so_vento_falha_nao_repete_download_da_noaa(monkeypatch, r, tmp_path):
    monkeypatch.setattr(f, "vento_openmeteo", cai)
    monkeypatch.setattr(f, "vento_noruega", cai)
    chamadas = []
    def direto(agora, dias):
        chamadas.append(agora)
        return nomads.Recortes(CICLO, {i: {X: celula()} for i in range(24*dias) if i % 3 == 0 and 3 <= i % 24 <= 18})
    monkeypatch.setattr(nomads, "baixa", direto)
    ar, erros = f.com_memoria("vento", r.ventos([X]), tmp_path, AGORA)
    assert len(erros) == 2 and ar["fonte"] == f.FONTES[f.NOAA]
    mapa, _ = f.com_memoria("largo", r.mapas([X], {"modelo": f.NOAA}), tmp_path, AGORA)
    assert mapa["fonte"] == ar["fonte"] and chamadas == [AGORA]
