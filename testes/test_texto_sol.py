from datetime import date, datetime, timezone

from surfcast import texto
from surfcast.fontes import LOCAL
from surfcast.sol import lua, nasce_poe


def test_tamanho_e_corpo():
    assert texto.tamanho(0.62) == "0,4 a 0,6 m"
    assert texto.tamanho(0.2) == "menos de 30 cm"
    assert texto.corpo(0.62) == "no joelho" and texto.corpo(1.9) == "na cabeça"


def test_rumos():
    assert [texto.rumo(g) for g in (0, 44, 90, 137, 180, 338, 359)] == ["norte", "nordeste", "leste", "sudeste", "sul", "norte", "norte"]


def test_resumo_do_vento_fala_do_vento_e_nao_da_onda():
    # a direção da onda (dir) é sul; a do vento (vdir) é nordeste
    horas = [{"h": h, "kmh": 30.0, "vdir": 45.0, "dir": 180.0} for h in range(5, 18)]
    assert texto.vento_do_dia(horas) == "Vento nordeste de 30 km/h o dia todo."
    vira = [{"h": h, "kmh": 8.0 if h < 11 else 25.0, "vdir": 300.0 if h < 11 else 60.0, "dir": 180.0} for h in range(5, 18)]
    assert texto.vento_do_dia(vira) == "Vento noroeste de 8 km/h de manhã e nordeste de 25 km/h à tarde."


def test_manchete_acompanha_a_nota():
    j = {"ini": 6, "fim": 9}
    assert texto.manchete("Hoje", "Ubu", None) == "Hoje não tem onda"
    assert texto.manchete("Hoje", "Ubu", {**j, "nota": 3.0}) == "Hoje tá fraco. Menos ruim em Ubu, 6h às 9h"
    assert texto.manchete("Hoje", "Ubu", {**j, "nota": 6.5}) == "Hoje vale ir pra Ubu, 6h às 9h"
    assert texto.manchete("Hoje", "Ubu", {**j, "nota": 9.4}) == "Hoje tá clássico em Ubu, 6h às 9h"
    assert texto.horario(8, 8) == "às 8h"


def test_manchete_usa_o_artigo_do_nome():
    j = {"ini": 6, "fim": 9}
    assert texto.manchete("Hoje", "Riviera", {**j, "nota": 5.0}, "a") == "Hoje dá pra brincar na Riviera, 6h às 9h"
    assert texto.manchete("Hoje", "Tombo", {**j, "nota": 7.0}, "o") == "Hoje vale ir pro Tombo, 6h às 9h"
    assert texto.manchete("Hoje", "Praia da Costa", {**j, "nota": 7.0}, "a") == "Hoje vale ir pra Praia da Costa, 6h às 9h"
    assert texto.manchete("Hoje", "Buraco", {**j, "nota": 3.0}, "o") == "Hoje tá fraco. Menos ruim no Buraco, 6h às 9h"


def test_descreve_a_praia_pelo_que_a_conta_achou():
    dirs = list(range(0, 360, 10))
    aberta = [1.0 if 60 <= d <= 180 else 0.2 for d in dirs]
    s, c = texto.descreve(110, dirs, aberta)
    assert "virada pra leste" in s and "de nordeste a sul" in s and "vento de oeste" in s and c.startswith("Praia aberta")
    s, c = texto.descreve(175, dirs, [0.5 if 170 <= d <= 190 else 0.1 for d in dirs])
    assert "a ondulação de sul" in s and c.startswith("Praia abrigada")


def test_nascer_e_por_do_sol_em_guarapari():
    n, p = nasce_poe(date(2026, 12, 23), -20.75, -40.55)
    assert n.astimezone(LOCAL).strftime("%H:%M") in ("04:58", "04:59", "05:00")
    assert p.astimezone(LOCAL).strftime("%H:%M") in ("18:22", "18:23", "18:24")


def test_lua_cheia_do_natal_de_2026():
    assert lua(datetime(2026, 12, 24, 1, tzinfo=timezone.utc)) == {"fase": "cheia", "sizigia": True}
    assert lua(datetime(2026, 12, 9, 12, tzinfo=timezone.utc))["fase"] == "nova"


def test_texto_falado_sem_para_nem_esta_nem_ponto_e_virgula():
    import json
    from surfcast.gerar import RAIZ
    j = {"hb": 0.62, "tp": 9, "dir": 160, "vdir": 300, "kmh": 10, "mare": "enchendo"}
    frases = [texto.da_praia({**j, "vento": v}) for v in texto.EFEITO] + [texto.manchete("Hoje", "Ubu", {"ini": 6, "fim": 9, "nota": n}) for n in (3, 5, 7, 8, 9.5)]
    frases += [p.get(c, "") for p in json.loads((RAIZ / "dados/praias.json").read_text(encoding="utf-8"))["praias"] for c in ("sobre", "certeza")]
    assert not [f for f in frases if " para " in f or " está " in f or ";" in f]
    assert frases[1] == "Série no joelho, 0,4 a 0,6 m. Ondulação de sul, 9 s. Terral alisando, 10 km/h. Maré enchendo."
