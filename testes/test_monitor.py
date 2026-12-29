"""Verificação semanal offline, sem instalar as bibliotecas científicas da coleta."""
from datetime import date, timedelta
import json

import pytest

from ferramentas.satelite import monitor as m


def test_corte_defasagem_e_tamanho():
    assert m.janela(date(2027, 1, 6)) == []
    assert m.janela(date(2027, 1, 7)) == [date(2026, 12, 30)]
    dias = m.janela(date(2027, 2, 15))
    assert (dias[0], dias[-1]) == (date(2027, 1, 11), date(2027, 2, 7))
    assert len(dias) * len(m.SATELITES) == 112
    assert len(set(m.CELULAS)) == 24
    assert dict(zip(m.estudo.MODELOS, m.PESOS)) == {
        "meteofrance_wave": .5, "ncep_gfswave025": .3, "dwd_gwam": 0, "ecmwf_wam025": .2}


def test_mesmos_dias_sem_treino_nem_mistura_de_estados(monkeypatch):
    monkeypatch.setattr(m.estudo, "pesos", lambda *args: pytest.fail("não pode treinar de novo"))
    a = ("2026-12-30", (-20, -40), .5, [1., 0., 14., 0.])
    b = ("2026-12-31", (-19, -39.5), 1., [1., 2., 0., 2.])
    c = ("2026-12-31", (-24, -46), .5, [.5, 2., 6., 3.])
    por_estado = m.compara([a, a, b, c])
    es = por_estado["ES"]
    assert es["pares"] == 3 and es["dias"] == 2
    assert es["mfwam_cm"] == es["mix_cm"] == 25 and es["diferenca_cm"] == 0
    assert es["dias_mix_melhor"] == 1
    assert por_estado["SP"]["mfwam_cm"] == 0 and por_estado["SP"]["mix_cm"] == 95
    assert "mix_cm" not in m.compara([a])["SP"]


def resposta(dia):
    campos = [m.CAMPO + "_" + modelo for modelo in m.estudo.MODELOS]
    horas = [f"{dia}T{h:02}:00" for h in range(24)]
    return [{"latitude": a, "longitude": o, "utc_offset_seconds": 0,
             "hourly": {"time": horas.copy(), **{k: [1.] * 24 for k in campos}},
             "hourly_units": {k: "m" for k in campos}} for a, o in m.CELULAS]


def test_um_lote_sem_substituir_celula_sem_mfwam(monkeypatch):
    dia = date(2027, 1, 5)
    dados = resposta(dia)
    dados[-1]["hourly"][m.CAMPO + "_meteofrance_wave"] = [None] * 24
    pedidos = []
    def busca(url, parametros):
        pedidos.append(parametros)
        return dados
    monkeypatch.setattr(m.fontes, "busca", busca)
    grade = m.previsoes([dia])
    assert len(pedidos) == 1 and pedidos[0]["hourly"] == "wave_height_previous_day1"
    assert len(grade) == 24 and not grade[-20.75, -40.5]
    assert len(grade[-24, -46]) == 24


@pytest.mark.parametrize("caso", ["célula", "data", "unidade", "fuso", "NaN", "ausente"])
def test_recusa_falhas_silenciosas(monkeypatch, caso):
    dia = date(2027, 1, 1)
    dados = resposta(dia)
    chave = m.CAMPO + "_ecmwf_wam025"
    if caso == "célula":
        dados[0]["latitude"] = -1
    if caso == "data":
        dados[0]["hourly"]["time"][1] = "2026-12-28T01:00"
    if caso == "unidade":
        dados[0]["hourly_units"][chave] = "cm"
    if caso == "fuso":
        dados[0]["utc_offset_seconds"] = -10800
    if caso == "NaN":
        dados[0]["hourly"][chave] = [float("nan")] * 24
    if caso == "ausente":
        dados.pop()
    monkeypatch.setattr(m.fontes, "busca", lambda *a: dados)
    with pytest.raises(ValueError):
        m.previsoes([dia])


def test_janela_inicial_e_sem_observacoes(monkeypatch, tmp_path):
    hoje = m.CORTE + timedelta(days=m.ATRASO)
    assert "situacao" in m.monitora(hoje, tmp_path)
    monkeypatch.setattr(m, "previsoes", lambda dias: {})
    monkeypatch.setattr(m, "observacoes", lambda *args: ([], []))
    curto = m.monitora(hoje + timedelta(days=1), tmp_path)
    assert "sem pares" in m.resumo(curto) and "erro" not in curto
    completo = m.monitora(hoje + timedelta(days=28), tmp_path)
    assert "sem nenhum par no ES" in completo["erro"]


def test_falha_grava_json_e_resumo_antes_de_encerrar(monkeypatch, tmp_path):
    def falha(*args):
        raise ValueError("sem dados da NOAA")
    monkeypatch.setattr(m, "monitora", falha)
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(tmp_path / "resumo.md"))
    with pytest.raises(SystemExit) as e:
        m.principal(tmp_path)
    assert e.value.code != 0
    erro = json.loads((tmp_path / "monitor.json").read_text(encoding="utf8"))["erro"]
    assert "sem dados da NOAA" in erro and erro in (tmp_path / "resumo.md").read_text(encoding="utf8")
