import json
from datetime import datetime, timedelta

import pytest

from surfcast.fontes import LOCAL
from surfcast.gerar import RAIZ
from surfcast.mare import COMPONENTES, Mare, velocidade

MARE = Mare.carrega(RAIZ / "dados/mares/ubu.json")

# Uma em cada 29 marés de 2026, das Tábuas das Marés da Marinha
TABUAS = json.loads((RAIZ / "testes/tabuas_marinha.json").read_text(encoding="utf-8"))


def local(t):
    return datetime.fromisoformat(t).replace(tzinfo=LOCAL)


def test_velocidades_das_componentes():
    certo = {"M2": 28.9841042, "S2": 30.0, "N2": 28.4397295, "K2": 30.0821373, "K1": 15.0410686, "O1": 13.9430356, "M4": 57.9682084, "SA": 0.0410686}
    for nome, v in certo.items():
        assert abs(velocidade(nome) - v) < 1e-5, nome
    assert set(MARE_NOMES := {n for n, *_ in MARE.partes}) <= set(COMPONENTES) and len(MARE_NOMES) > 25


@pytest.mark.parametrize("porto, media, nove_em_dez", [("riacho", 5, 12), ("tubarao", 5, 12), ("ubu", 5, 12), ("santos", 15, 35)])
def test_reproduz_a_tabua_da_marinha(porto, media, nove_em_dez):
    m, dt, dz = Mare.carrega(RAIZ / f"dados/mares/{porto}.json"), [], []
    for t, altura in TABUAS[porto]:
        t = local(t)
        # em Santos a tábua traz alguns repiques que o ajuste não separa; valem os que têm par
        perto = min(m.extremos(t - timedelta(hours=3), t + timedelta(hours=3)), key=lambda e: abs(e["hora"] - t), default=None)
        if perto is None:
            continue
        dt.append(abs((perto["hora"] - t).total_seconds()) / 60)
        dz.append(abs(perto["altura"] - altura))
    assert len(dt) >= 0.97 * len(TABUAS[porto])
    assert sum(dt) / len(dt) <= media and sorted(dt)[int(.9 * len(dt))] <= nove_em_dez, (porto, sum(dt) / len(dt), sorted(dt)[-6:])
    assert sum(dz) / len(dz) <= 0.03 and max(dz) <= 0.08, (porto, sum(dz) / len(dz), max(dz))


def test_segue_valendo_na_virada_do_ano():
    e = MARE.extremos(local("2026-12-28T00:00"), local("2027-01-10T00:00"))
    assert 46 <= len(e) <= 54
    assert all(a["tipo"] != b["tipo"] for a, b in zip(e, e[1:]))
    assert all(-0.4 < x["altura"] < 2.1 for x in e)


def test_fator_e_atraso_no_extremo_norte():
    base, longe = Mare.carrega(RAIZ / "dados/mares/riacho.json"), Mare.carrega(RAIZ / "dados/mares/riacho.json", 1.75, 12)
    t = local("2026-12-23T10:00")
    assert abs(longe.nivel(t + timedelta(minutes=12)) - 1.75 * base.nivel(t)) < 1e-9
    a, b = base.extremos(t, t + timedelta(hours=14))[0], longe.extremos(t, t + timedelta(hours=14))[0]
    assert abs((b["hora"] - a["hora"]).total_seconds() / 60 - 12) <= 2 and b["altura"] > 1.6 * a["altura"]


def test_toda_mare_usada_existe():
    cfg = json.loads((RAIZ / "dados/praias.json").read_text(encoding="utf-8"))
    assert {p["mare_de"] for p in cfg["praias"]} == set(cfg["mares"])
    assert all((RAIZ / f"dados/mares/{m['estacao']}.json").exists() for m in cfg["mares"].values())
