import json
import math
import random

import pytest

from surfcast.gerar import RAIZ
from surfcast.onda import Alcance, altura_profunda, comprimento, na_praia, periodos_de_pico, quebra, surfavel

DADOS = json.loads((RAIZ / "dados/alcance.json").read_text(encoding="utf-8"))
ABERTA = Alcance([5, 17], [[1.0] * 36] * 2)


def alcance(praia):
    return Alcance(DADOS["periodos"], DADOS["praias"][praia]["tabela"])


def test_comprimento_de_onda_nos_dois_limites():
    assert comprimento(10, 500) == pytest.approx(9.81 * 100 / (2 * math.pi), rel=1e-3)  # água profunda
    assert comprimento(14, 1) == pytest.approx(14 * math.sqrt(9.81), rel=0.02)  # água rasa


def test_altura_profunda_conserva_energia():
    assert altura_profunda(1, 8, 500) == pytest.approx(1, abs=1e-3)
    assert 0.7 < altura_profunda(1, 12, 3) < 0.8  # 1 m em 3 m de fundo já empinou: lá fora era menor


def test_quebra_de_komar_e_gaughan():
    assert quebra(10 * 1.0 ** 2) == pytest.approx(1.55, abs=0.01)  # 1 m com 10 s
    assert quebra(14 * 1.0 ** 2) > quebra(7 * 1.0 ** 2)


def test_vaga_curta_nao_vira_onda():
    assert surfavel(3.4) == 0 and surfavel(6) == 1
    vaga = na_praia([{"h": 1.0, "t": 2.6, "dir": 60}], 3.0, ABERTA, 20)
    assert vaga["hb"] < 0.2


def test_mais_onda_nunca_diminui_a_onda():
    rnd = random.Random(7)
    for _ in range(300):
        trens = [{"h": rnd.uniform(0.1, 2), "t": rnd.uniform(5, 11), "dir": rnd.uniform(0, 360)} for _ in range(2)]
        a = na_praia(trens, None, ABERTA, 20)["hb"]
        b = na_praia([{**t, "h": t["h"] * 1.3} for t in trens], None, ABERTA, 20)["hb"]
        assert b > a


def test_periodo_de_pico_fica_acima_do_medio_e_limitado():
    t = [{"h": 1.0, "t": 7.0}]
    periodos_de_pico(t, 30.0)
    assert t[0]["tp"] == pytest.approx(7 * 1.5 * 1.02)
    periodos_de_pico(t, 1.0)
    assert t[0]["tp"] == pytest.approx(7 * 1.02)


def test_sem_onda_devolve_zero():
    assert na_praia([{"h": None, "t": None, "dir": None}], None, ABERTA, 20)["hb"] == 0


def test_alcance_faz_sentido_no_mapa():
    for nome, p in DADOS["praias"].items():
        assert all(0 <= v <= 1.15 for linha in p["tabela"] for v in linha), nome
        assert alcance(nome)(8, p["olha"] + 180) < 0.45, f"{nome}: onda vindo de terra"
        # nas enseadas mais fechadas (Praia do Morro, Pernambuco) chega menos da metade, mesmo de frente
        assert alcance(nome)(8, p["olha"]) > (0.55 if max(p["tabela"][2]) > 0.8 else 0.3), f"{nome}: onda de frente"
    # leste entra direto em D'Ulé e contorna a ponta para chegar a Meaípe
    assert alcance("ule")(8, 90) > 1.7 * alcance("meaipe")(8, 90)
    # swell de sul favorece Castelhanos
    assert alcance("castelhanos")(12, 180) > alcance("ule")(12, 180)


def test_interpolacao_da_a_volta_no_norte():
    a = alcance("ule")
    assert a(8, 359.99) == pytest.approx(a(8, 0), abs=1e-3)
    assert a(8, 365) == pytest.approx(a(8, 5))
    assert a(2, 90) == a(5, 90) and a(30, 90) == a(17, 90)
