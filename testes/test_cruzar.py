from datetime import datetime
from io import BytesIO
from urllib.error import URLError

import pytest

from surfcast import cruzar, fontes as f, gerar, rodada
from ferramentas.satelite import confere_24h as prova


def test_falta_de_um_modelo_nao_vira_voto_duplo():
    trio = {"mfwam": [0, 70, 90], "gfs": [10, None, 100], "gwam": [50, 120, 170]}
    v = cruzar.painel(trio, slice(0, 3))
    assert v["media"] == [.20, None, 1.20]
    assert v["mediana"] == [.10, None, 1.]
    assert v["mix"] == [.02, None, .92]
    assert all(a[1] is None for a in v.values())
    del trio["gwam"]
    assert cruzar.painel(trio, slice(0, 3)) is None


def test_confianca_da_janela_na_quebra():
    cm = {"mfwam": [60, 70, 49, 80], "gfs": [80, 110, 75, 75], "gwam": [75, None, 75, 80]}
    assert cruzar.divergem(cm, 0, 3)
    assert not cruzar.divergem(cm, 0, 0)
    cm["gfs"][1] = None
    assert not cruzar.divergem(cm, 0, 3)


def test_grade_repete_conexao_interrompida_sem_repedir_a_outra_fonte(monkeypatch):
    chamadas, pausas = [], []
    def abre(pedido, **opcoes):
        chamadas.append(pedido.full_url)
        if len(chamadas) < 3:
            raise URLError("The handshake operation timed out")
        return BytesIO(b'[{"latitude":-20.5,"longitude":-40,"hourly":{}}]')
    monkeypatch.setattr(f.urllib.request, "urlopen", abre)
    monkeypatch.setattr(f.time, "sleep", pausas.append)
    p = (-20.5, -40.)
    assert p in rodada._reservas(f.GWAM, {p}, ["05:00"]*192)
    assert pausas == [4., 8.]
    assert len(set(chamadas)) == 1 and f.GWAM in chamadas[0]


def test_alternativas_so_consultam_cada_grade_uma_vez(monkeypatch):
    agora = datetime(2026, 12, 29, tzinfo=f.LOCAL)
    r = rodada.Rodada(agora, 7, gerar.LARGO)
    p = (-20.5, -40.)
    mar = {"horas":r.horas}
    entradas = []
    def consulta(m, *args):
        entradas.append(m)
        if m == f.GWAM:
            raise f.FonteFora("teste")
        return {p: {"time": r.horas, **{c: [1.]*192 for c in f.CAMPOS_MAR}}}
    monkeypatch.setattr(rodada, "_reservas", consulta)
    for _ in range(2):
        alt = r.alternativas([p], {p:{p:25}}, mar)
        assert alt[f.GFS][0]["modelo"] == f.GFS
        assert not alt.get(f.GWAM, [None])[0]
    assert entradas == [f.GFS, f.GWAM]
    assert not r.alternativas([p], {}, {**mar, "velho":True})


def test_compara_mesma_fisica_cada_pico_sem_mudar_previsao():
    hora = datetime(2026, 12, 29, tzinfo=f.LOCAL)
    r = rodada.Rodada(hora, 7, gerar.LARGO)
    dados = {c:[1.]*192 for c in f.CAMPOS_MAR}
    dados["swell_wave_period"] = dados["wave_period"] = [8.]*192
    dados["wind_wave_height"] = dados["secondary_swell_wave_height"] = [0.]*192
    pm = f.ponto_mar((-20, -40), dados, 15, f.GFS)
    mar = {"horas":r.horas,"pontos":[{**pm, "modelo":f.MFWAM}]}
    cfg = {"praias":[{"id":"a"}, {"id":"b","fator":.5}]}
    alc = {"periodos":[3,20], "praias":{k:{"tabela":[[1.],[1.]], "prof_ponto":15} for k in "ab"}}
    p = {"primeira":5, "ultima":18, "dias":[{"data":"2026-12-29"},{"data":"2026-12-30"}],
         "praias":[{"id":k, "no":0, "hb":[.2]*28, "nota":[8]*28} for k in "ab"], "vento":{"velho":False}}
    cruzar.compara(p, mar, {f.GFS:[pm], f.GWAM:[{**pm,"modelo":f.GWAM}]}, alc, cfg)
    a, b = p["praias"]
    assert a["hb"] == [.2]*28 and b["nota"] == [8]*28
    assert a["modelos_cm"]["gfs"][0] == pytest.approx(2*b["modelos_cm"]["gfs"][0], abs=1)
    assert p["comparacao"]["data"] == "2026-12-30"
    assert p["comparacao"]["praias"]["a"]["mfwam"] == [.2]*14
    p.pop("comparacao")
    p["vento"]["velho"] = True
    cruzar.compara(p, mar, {f.GFS:[pm], f.GWAM:[pm]}, alc, cfg)
    assert "comparacao" not in p


def test_uma_mediana_por_passagem_sem_duplicar_em_duas_celulas():
    def amostra(s, h, km=20):
        return dict(lat=-20., lon=-40.1, costa_km=km, satelite="3a",
                    utc=f"2026-03-01T23:59:{s}+00:00", hs_m=h)
    amostras = [amostra(25,1), amostra(26,1.1), amostra(27,6), amostra(28,3,9)]
    v = [1,1,2,2]
    grade = {q:{"2026-03-02T00:00":v} for q in [(-20,-40),(-20,-40.25)]}
    assert prova.pareia(amostras, grade, raio=20) == [("2026-03-02",(-20,-40),1.1,v)]
    assert prova.pareia(amostras[:2], grade) == []


def test_prova_da_mesmo_peso_a_cada_dia():
    exemplos = [("2026-03-01",None,1,[1.,1.,2.,1.])]*4+[("2026-03-02",None,2,[1.,2.,3.,2.])]
    assert prova.erros(exemplos, (0,1,0))["MFWAM"] == 50
    assert prova.pesos(exemplos) == (0.,1.,0.)
    assert prova.diferenca(exemplos, (1.,0.,0.)) == (2,0.,0.)


def test_pesos_com_quarto_modelo_no_mar_aberto():
    exemplos = [("2026-04-01",None,1,[0.,0.,0.,1.])]
    assert prova.pesos(exemplos, 4) == (0.,0.,0.,1.)
