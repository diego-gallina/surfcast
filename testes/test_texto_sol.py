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
    assert texto.manchete("Hoje", "Ubu", {**j, "nota": 3.0}) == "Hoje está fraco; o menos ruim é Ubu, das 6h às 9h"
    assert texto.manchete("Hoje", "Ubu", {**j, "nota": 6.5}) == "Hoje vale ir a Ubu, das 6h às 9h"
    assert texto.manchete("Hoje", "Ubu", {**j, "nota": 9.4}) == "Hoje é dia clássico em Ubu, das 6h às 9h"
    assert texto.horario(8, 8) == "às 8h"


def test_nascer_e_por_do_sol_em_guarapari():
    n, p = nasce_poe(date(2026, 12, 23), -20.75, -40.55)
    assert n.astimezone(LOCAL).strftime("%H:%M") in ("04:58", "04:59", "05:00")
    assert p.astimezone(LOCAL).strftime("%H:%M") in ("18:22", "18:23", "18:24")


def test_lua_cheia_do_natal_de_2026():
    assert lua(datetime(2026, 12, 24, 1, tzinfo=timezone.utc)) == {"fase": "cheia", "sizigia": True}
    assert lua(datetime(2026, 12, 9, 12, tzinfo=timezone.utc))["fase"] == "nova"
