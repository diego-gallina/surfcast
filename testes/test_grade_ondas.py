"""Quando o MFWAM muda de grade, só aceitamos pontos no mar com cobertura válida."""
from datetime import datetime, timedelta

import pytest

from surfcast import fontes, gerar

A, B = (-19.625, -39.7917), (-21.125, -40.875)
MAR, TERRA = (-21.1667, -40.8333), (-21.0833, -40.9167)
AGORA = datetime(2026, 12, 29, tzinfo=fontes.LOCAL)
HORAS = [(AGORA + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M") for i in range(192)]


def previsao(ponto):
    h = {c: [1.0] * len(HORAS) for c in fontes.CAMPOS_MAR}
    return {"latitude": ponto[0], "longitude": ponto[1], "hourly": {**h, "time": HORAS.copy()}}


@pytest.mark.parametrize("falha", ["terra", "nulos", "sem_trens", "incompleto", "periodo", "horarios", "poucas_horas"])
def test_so_substitui_o_ponto_ruim(monkeypatch, falha):
    ruim = previsao(TERRA if falha == "terra" else B)
    h = ruim["hourly"]
    if falha == "nulos":
        h["wave_height"] = [None] * 192
    if falha == "sem_trens":
        for t in fontes.TRENS:
            h[f"{t}_height"] = [None] * 192
    if falha == "incompleto":
        h["wave_period"].pop()
    if falha == "periodo":
        h["swell_wave_period"][29:32] = [None] * 3
        h["secondary_swell_wave_height"] = [0] * 192
    if falha == "horarios":
        h["time"][27] = h["time"][28]
    if falha == "poucas_horas":
        h["wave_height"] = [1 if (i % 24 in range(5, 19) and i < 72) else None for i in range(192)]

    chamadas = []

    def busca(url, params, *args):
        if params.get("models") != "meteofrance_wave":
            raise fontes.FonteFora("bônus indisponível")
        chamadas.append(params["cell_selection"])
        if len(chamadas) == 1:
            return [previsao(A), ruim]
        assert params["latitude"] == str(MAR[0])
        return previsao(MAR)

    monkeypatch.setattr(fontes, "busca", busca)
    mar = fontes.ondas([A, B], 8, {B: {MAR: 21.5}})
    assert chamadas == ["sea", "nearest"]
    assert [(p["lat"], p["lon"], p["prof"]) for p in mar["pontos"]] == [(*A, None), (*MAR, 21.5)]


def test_sem_alternativa_preserva_busca_boa(tmp_path, monkeypatch):
    fontes.com_memoria("ondas", [lambda: {"pontos": ["reserva"]}], tmp_path, AGORA)
    anterior = (tmp_path / "ondas.json").read_bytes()
    monkeypatch.setattr(fontes, "busca", lambda *args: previsao(TERRA))
    busca = lambda: fontes.ondas([B], 8, {B: {MAR: 21.5}})
    mar, avisos = fontes.com_memoria("ondas", [busca], tmp_path, AGORA + timedelta(hours=7))
    assert mar["velho"] and mar["pontos"] == ["reserva"] and avisos
    assert (tmp_path / "ondas.json").read_bytes() == anterior
    with pytest.raises(fontes.FonteFora):
        fontes.com_memoria("ondas", [busca], tmp_path, AGORA + timedelta(days=5))


def test_recusa_horarios_quebrados(monkeypatch):
    ponto = previsao(A)
    ponto["hourly"]["time"].pop(12)
    monkeypatch.setattr(fontes, "busca", lambda *args: ponto)
    with pytest.raises(fontes.FonteFora, match="horários"):
        fontes.ondas([A], 8)


def test_toda_a_costa_tem_alternativa():
    grade = gerar.le("grade_ondas.json")
    assert [tuple(p) for p, _ in grade] == gerar.pontos_de_busca()[0]
    for _, opcoes in grade:
        assert opcoes and all(h > 6 for a, o, h in opcoes)
        assert len({(a, o) for a, o, h in opcoes}) == len(opcoes)
