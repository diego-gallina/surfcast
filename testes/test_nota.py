import random

import pytest

from surfcast.nota import avalia, mare, rotulo, vento


def sorteia(rnd):
    return dict(hb=rnd.uniform(0, 4), tp=rnd.uniform(4, 17), kmh=rnd.uniform(0, 60), de_onde=rnd.uniform(0, 360), olha=rnd.uniform(0, 360), q_mare=rnd.choice([None, rnd.random()]))


def test_nota_sempre_entre_0_e_10_e_as_parcelas_fecham():
    rnd = random.Random(1)
    for _ in range(3000):
        r = avalia(**sorteia(rnd))
        assert 0 <= r["nota"] <= 10
        soma = sum(r["partes"].values())
        assert sum(r["maximo"].values()) == pytest.approx(10, abs=0.2)
        if r["teto"]:
            assert r["nota"] <= soma + 0.21
        else:
            assert r["nota"] == pytest.approx(soma, abs=0.21)


def test_sem_onda_nao_ha_vento_que_salve():
    assert avalia(0.3, 14, 5, 300, 120, 1.0)["nota"] <= 1.0
    assert rotulo(avalia(0.3, 14, 5, 300, 120, 1.0)["nota"]) == "Sem onda"


def test_vento_piora_com_a_forca_e_ao_virar_para_maral():
    for d in range(0, 181, 15):
        q = [vento(k, d, 0)[0] for k in range(0, 60, 5)]
        assert all(a >= b for a, b in zip(q, q[1:])), d
    q = [vento(20, d, 0)[0] for d in range(0, 181, 5)]
    assert all(b >= a - 1e-9 for a, b in zip(q, q[1:]))


def test_nordeste_e_terral_em_ubu_e_lateral_em_ule():
    assert vento(20, 45, 181)[1] == "terral"
    assert vento(20, 45, 116)[1] == "lateral"
    assert vento(20, 45, 181)[0] > 2 * vento(20, 90, 116)[0] - 0.2


def test_dia_classico_e_dia_ruim():
    assert avalia(1.9, 14, 10, 312, 132, None)["nota"] >= 9
    assert avalia(0.8, 6, 35, 100, 116, None)["nota"] < 3.5


def test_sem_vento_conhecido_nao_inventa_nota():
    assert avalia(1.0, 9, None, None, 116, None)["nota"] is None


def test_mare_so_conta_onde_a_preferencia_e_conhecida():
    assert mare(0.8, True, None) is None
    gosto = {"centro": 0.5, "enchendo": True}
    assert mare(0.8, True, gosto) == 1
    assert mare(0.8, False, gosto) < 1
    assert mare(0.0, True, gosto) < 0.5
