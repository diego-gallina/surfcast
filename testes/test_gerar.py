import json
import urllib.error
from datetime import datetime, timedelta
from io import BytesIO

import pytest

from surfcast import fontes, mistura, gerar, cruzar
from surfcast.fontes import LOCAL, FonteFora
from surfcast.gerar import DIAS, LARGO, POR_DIA, cameras, confere, janela, le, monta, percentil, pontos_de_busca, resumo_historico

AGORA = datetime(2026, 7, 10, 5, 7, tzinfo=LOCAL)
PRAIAS, REGIOES = le("praias.json")["praias"], le("praias.json")["regioes"]
H = [(AGORA.replace(hour=0, minute=0) + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M") for i in range(24 * (DIAS + 1))]


def mar(h=1.2, t=9.5, d=160.0):
    n = len(H)
    p = {"lat": -20.6, "lon": -40.4, "total": [h] * n, "periodo": [t * 1.1] * n, "dir": [d] * n,
         "trens": [{"h": [h] * n, "t": [t] * n, "dir": [d] * n}, {"h": [None] * n, "t": [None] * n, "dir": [None] * n}, {"h": [0.0] * n, "t": [0.0] * n, "dir": [0.0] * n}]}
    return {"horas": H, "pontos": [p] * len(pontos_de_busca()[0]), "rodada": "2026-07-09T21:00-03:00", "obtido_em": AGORA.isoformat()}


def ar(kmh=10.0, d=300.0):
    n = len(H)
    p = {"kmh": [kmh] * n, "dir": [d] * n, "rajada": [None] * n, "ar": [24.0] * n, "chuva": [0.0] * n, "desacordo": [1.0] * n}
    return {"fonte": "teste", "horas": H, "pontos": [p] * len(PRAIAS)}


def test_mix_es_fisica_nota_janela_e_placar_sem_mudar_sp(monkeypatch):
    onda = pontos_de_busca()[0]
    reserva = {tuple(k):{(a,b):h for a,b,h in ops} for k,ops in le("grade_reserva.json")}
    bruto = mar(h=1.)
    bruto["pontos"] = [{**pm, "modelo":fontes.MFWAM} for pm in bruto["pontos"]]
    v = ar()
    original = monta(AGORA, bruto, v)
    def busca(url, params, tentativas):
        assert params["models"] == "meteofrance_wave,ncep_gfswave025,ecmwf_wam025"
        assert params["cell_selection"] == "nearest" and params["forecast_days"] == 8
        coords = list(zip(map(float, params["latitude"].split(",")), map(float, params["longitude"].split(","))))
        assert len(coords) == len(set(coords)) and all(lat > -22 for lat,_ in coords)
        campos = ["wave_height_"+modelo for modelo in mistura.MODELOS]
        return [{"latitude":lat,"longitude":lon,"utc_offset_seconds":-10800,
                 "hourly_units":dict.fromkeys(campos,"m"),
                 "hourly":{"time":H, campos[0]:[2.]*len(H), campos[1]:[3.]*len(H),
                           campos[2]:[None if i == 5 else 2.5 for i in range(len(H))]}} for lat, lon in coords]
    monkeypatch.setattr(fontes, "busca", busca)
    p = gerar.com_mistura(AGORA, bruto, v, None, onda, reserva)
    assert p["estados"]["SP"] == original["estados"]["SP"]
    n_es = sum(x["regiao"] != "baixada" for x in PRAIAS)
    assert p["ondas"]["mix_es"]["praias"] == n_es
    assert p["ondas"]["mix_es"]["horas"] == n_es * 97
    assert "rodada" not in p["ondas"]
    assert len(resumo_historico(p)["mix_es"]) == n_es
    espera = monta(AGORA, mar(h=1.2), v)  # (0,5*2 + 0,3*3 + 0,2*2,5)/2
    for x, antes, corrigida in zip(p["praias"], original["praias"], espera["praias"]):
        if x["regiao"] == "baixada":
            assert x == antes and p["nos"][x["no"]] == original["nos"][x["no"]]
            continue
        assert x["mix_es_cm"][0] is None and x["hb"][0] == antes["hb"][0]
        assert x["modelos_cm"]["mfwam"] == [round(100*h) for h in antes["hb"]]
        assert x["mix_es_cm"][1:] == [round(100*h) for h in x["hb"][1:]]
        for k in ("hb","nota","dir","tp","kmh"):
            assert x[k][1:] == corrigida[k][1:]
        assert x["dias"][1:] == corrigida["dias"][1:]
    assert all(pm["total"][8] == pm["trens"][0]["h"][8] == 1. for pm in bruto["pontos"])
    alt = {m:bruto["pontos"] for m in (fontes.GFS, fontes.GWAM)}
    cruzar.compara(p, bruto, alt, le("alcance.json"), le("praias.json"))
    for x, antes in zip(p["praias"], original["praias"]):
        assert p["comparacao"]["praias"][x["id"]]["mfwam"] == antes["hb"][14:28]


def test_mix_es_protege_a_fonte_anterior(monkeypatch):
    onda, v, bruto = pontos_de_busca()[0], ar(), mar()
    bruto["pontos"] = [{**pm,"modelo":fontes.MFWAM} for pm in bruto["pontos"]]
    def falha(*args):
        raise FonteFora("ECMWF fora")
    monkeypatch.setattr(mistura, "consulta", falha)
    p = gerar.com_mistura(AGORA, bruto, v, None, onda, dict.fromkeys(onda, {}))
    assert p == monta(AGORA, bruto, v)
    assert mistura.ajusta({**bruto,"velho":True},p,onda,{})[1] == {}
    assert mistura.razao(1, 2, 1) == pytest.approx(1.3)
    for invalido in (None, 0, .01, float("inf"), -1, float("nan"), 40, "1"):
        assert mistura.razao(invalido, 1, 1) is None
    assert mistura.razao(1, None, 1) is None and mistura.razao(1, 1, None) is None
    assert mistura.razao(.1, 6, 1) is None


def test_previsao_completa_e_serializavel():
    p = json.loads(json.dumps(monta(AGORA, mar(), ar())))
    n = POR_DIA * DIAS
    assert [x["id"] for x in p["praias"]] == [x["id"] for x in PRAIAS] and len(PRAIAS) > 30
    for x in p["praias"]:
        for c in ("hb", "tp", "tpd", "dir", "nota", "vento", "kmh", "vdir", "entra", "teto"):
            assert len(x[c]) == n, c
        assert all(j and 0 <= j["nota"] <= 10 and p["primeira"] <= j["ini"] <= j["pico"] <= j["fim"] <= p["ultima"] for j in x["dias"])
        assert len(p["mares"][x["mare_de"]]["nivel"]) == n and x["no"] < len(p["nos"])
    assert set(resumo_historico(p)["praias"]) == {x["id"] for x in p["praias"]}


def test_melhor_de_cada_regiao_e_de_cada_estado():
    p = monta(AGORA, mar(), ar())
    nota = {x["id"]: x["dias"][0]["nota"] for x in p["praias"]}
    for g in p["regioes"]:
        dela = [x["id"] for x in p["praias"] if x["regiao"] == g["id"]]
        assert g["dias"][0]["melhor"] in dela and nota[g["dias"][0]["melhor"]] == max(nota[i] for i in dela)
        assert g["dias"][0]["manchete"].startswith("{quando} ")
        assert g["dias"][0]["confianca"] == "alta" and g["dias"][6]["confianca"] == "baixa"
    assert set(p["estados"]) == {"ES", "SP"}
    uf = {x["id"]: next(g["uf"] for g in REGIOES if g["id"] == x["regiao"]) for x in PRAIAS}
    assert all(uf[d["melhor"]] == e for e, dias in p["estados"].items() for d in dias)


def test_mar_aberto_do_mapa():
    t = [h for h in H if int(h[11:13]) in LARGO]
    bom, furado = ({"lat": a, "lon": -38.0, "h": [v] * len(t), "t": [8.4] * len(t), "dir": [101.6] * len(t)} for a, v in ((-20.0, 1.26), (-25.0, None)))
    g = monta(AGORA, mar(), ar(), {"horas": t, "pontos": [bom, furado]})["largo"]
    assert g["onde"] == [[-20.0, -38.0]] and len(g["h"]) == len(g["dir"]) == DIAS * len(LARGO)
    assert g["h"][0] == [13] and g["tp"][-1] == [8] and g["dir"][3] == [102]
    assert monta(AGORA, mar(), ar())["largo"] is None
    assert all(len(p) == 2 for p in le("largo.json")) and len(le("largo.json")) > 50


def test_configuracao_das_praias():
    ids, regioes = [x["id"] for x in PRAIAS], {g["id"] for g in REGIOES}
    assert len(set(ids)) == len(ids) and {x["regiao"] for x in PRAIAS} == regioes
    alc = le("alcance.json")["praias"]
    for x in PRAIAS:
        assert set(x["artigo"]) <= {"a", "o"} and alc[x["id"]]["prof_ponto"] > 6, x["id"]
        assert abs(alc[x["id"]]["lat"] - x["centro"][0]) < .02 and abs(alc[x["id"]]["lon"] - x["centro"][1]) < .02
        c = x.get("camera")
        assert c is None or c["dono"] and c["url"].startswith("https://") and {"link": True, "windy": "id" in c, "youtube": len(c.get("video", "")) == 11 and c.get("canal", "").startswith("UC")}[c["tipo"]]


def test_camera_que_saiu_do_ar_vira_a_do_canal(monkeypatch):
    p = {"praias": [{"nome": "A", "camera": {"tipo": "youtube", "video": v, "canal": "UCx"}} for v in ("morto", "vivo", "duvida")] + [{"nome": "B", "camera": None}]}
    monkeypatch.setattr(fontes, "video_no_ar", lambda v: {"morto": False, "vivo": True, "duvida": None}[v])
    cameras(p)
    assert ["video" in (x["camera"] or {}) for x in p["praias"]] == [False, True, True, False]
    assert p["praias"][0]["camera"]["canal"] == "UCx"


def test_sem_vento_sai_onda_mas_nao_sai_nota():
    v = ar()
    v["pontos"] = [{**v["pontos"][0], "kmh": [None] * len(H), "dir": [None] * len(H)}] * len(PRAIAS)
    p = monta(AGORA, mar(), v)
    assert p["praias"][0]["hb"][10] > 0 and p["praias"][0]["nota"][10] is None
    d = p["regioes"][0]["dias"][0]
    assert d["melhor"] is None and "sem previsão" in d["manchete"]


def test_previsao_quebrada_nao_passa():
    confere(monta(AGORA, mar(), ar()))
    v = ar()
    v["pontos"] = [{**v["pontos"][0], "kmh": [None] * len(H)}] * len(PRAIAS)
    with pytest.raises(ValueError, match="nota faltando"):
        confere(monta(AGORA, mar(), v))
    with pytest.raises(ValueError, match="fora do possível"):
        confere(monta(AGORA, mar(h=12.0, t=14.0), ar()))


def test_melhor_janela():
    notas = [3, 3, 5, 6, 6.5, 6.4, 4, 3]
    j = janela([{"h": 5 + i, "nota": n, "hb": 1.0, "tp": 9.0, "dir": 160, "kmh": 10, "vdir": 300, "vento": "terral", "mare": "enchendo"} for i, n in enumerate(notas)])
    assert (j["ini"], j["pico"], j["fim"], j["nota"]) == (8, 9, 10, 6.5)
    assert janela([]) is None


def test_percentil():
    c = le("clima.json")
    v = c["praias"]["ule"][6]
    assert percentil(0, c["quantis"], v) == 1 and percentil(9, c["quantis"], v) == 99
    assert percentil(v[5], c["quantis"], v) == 50


def test_usa_a_reserva_e_depois_a_memoria(tmp_path):
    def cai():
        raise FonteFora("fora do ar")
    d, avisos = fontes.com_memoria("vento", [cai, lambda: {"valor": 1.23456}], tmp_path, AGORA)
    assert d["valor"] == 1.23456 and len(avisos) == 1 and "velho" not in d
    d, _ = fontes.com_memoria("vento", [cai, cai], tmp_path, AGORA + timedelta(days=1))
    assert d["velho"] and d["valor"] == 1.23
    with pytest.raises(FonteFora):
        fontes.com_memoria("vento", [cai], tmp_path, AGORA + timedelta(days=9))


def test_cota_diaria_estourada_nao_insiste(monkeypatch):
    vezes = []

    def recusa(req, timeout):
        vezes.append(1)
        raise urllib.error.HTTPError(req.full_url, 429, "x", {}, BytesIO(b'{"reason":"Daily API request limit exceeded."}'))
    monkeypatch.setattr(fontes.urllib.request, "urlopen", recusa)
    with pytest.raises(FonteFora, match="Daily"):
        fontes.busca("https://exemplo.org/a", {}, espera=0)
    assert len(vezes) == 1


def test_falha_de_rede_tenta_de_novo(monkeypatch):
    vezes = []

    def oscila(req, timeout):
        vezes.append(1)
        if len(vezes) < 3:
            raise urllib.error.URLError("caiu")
        return BytesIO(b'{"ok": 1}')
    monkeypatch.setattr(fontes.urllib.request, "urlopen", oscila)
    assert fontes.busca("https://exemplo.org/a", {}, espera=0) == {"ok": 1} and len(vezes) == 3


def test_media_dos_modelos_de_vento(monkeypatch):
    n, h = 60, {"time": [f"h{i}" for i in range(60)]}
    for m, (v, d) in {"ecmwf_ifs": (20, 350), "gfs_seamless": (30, 10), "meteofrance_seamless": (None, None)}.items():
        h[f"wind_speed_10m_{m}"], h[f"wind_direction_10m_{m}"] = [v] * n, [d] * n
    monkeypatch.setattr(fontes, "busca", lambda *a, **k: {"hourly": h})
    p = fontes.vento_openmeteo([(-20, -40)], 3)["pontos"][0]
    assert p["kmh"][0] == 25 and (p["dir"][0] < 5 or p["dir"][0] > 355)  # não pode dar 180


def test_alem_tem_previsao_propria_sem_copiar_ubu():
    p = monta(AGORA, mar(d=100.), ar())
    por_id = {x["id"]: x for x in p["praias"]}
    a, u = por_id["alem"], por_id["ubu"]
    assert a["regiao"] == u["regiao"] == "guarapari"
    assert a["mare_de"] == u["mare_de"] == "ubu"
    assert a["lat"] != u["lat"] and a["lon"] != u["lon"]
    assert a["hb"] != u["hb"]
    alc = le("alcance.json")["praias"]
    assert alc["alem"]["olha"] != alc["ubu"]["olha"]
    assert alc["alem"]["tabela"] != alc["ubu"]["tabela"]
