from datetime import datetime, timedelta

from surfcast.fontes import LOCAL
from surfcast.mare import COMPONENTES, Mare, velocidade
from surfcast.gerar import RAIZ

MARE = Mare.carrega(RAIZ / "dados/mare_ubu.json")

# Tábua das Marés 2026 da Marinha, Terminal da Ponta do Ubu
TABUA = [("2026-01-02T02:29", 1.54), ("2026-01-02T08:38", 0.35), ("2026-02-03T04:02", 1.54), ("2026-02-03T10:06", 0.28), ("2026-02-03T15:55", 1.62),
         ("2026-03-19T09:23", 0.08), ("2026-03-19T15:21", 1.76), ("2026-04-18T15:38", 1.71), ("2026-12-23T02:32", 1.60), ("2026-12-23T08:44", 0.28),
         ("2026-12-23T14:23", 1.47), ("2026-12-23T20:59", -0.05)]


def local(t):
    return datetime.fromisoformat(t).replace(tzinfo=LOCAL)


def test_velocidades_das_componentes():
    certo = {"M2": 28.9841042, "S2": 30.0, "N2": 28.4397295, "K2": 30.0821373, "K1": 15.0410686, "O1": 13.9430356, "M4": 57.9682084, "SA": 0.0410686}
    for nome, v in certo.items():
        assert abs(velocidade(nome) - v) < 1e-5, nome
    assert set(MARE_NOMES := {n for n, *_ in MARE.partes}) <= set(COMPONENTES) and len(MARE_NOMES) > 25


def test_reproduz_a_tabua_da_marinha():
    for t, altura in TABUA:
        t = local(t)
        perto = min(MARE.extremos(t - timedelta(hours=3), t + timedelta(hours=3)), key=lambda e: abs(e["hora"] - t))
        assert abs((perto["hora"] - t).total_seconds()) <= 10 * 60, (t, perto)
        assert abs(perto["altura"] - altura) <= 0.04, (t, perto)


def test_segue_valendo_na_virada_do_ano():
    e = MARE.extremos(local("2026-12-28T00:00"), local("2027-01-10T00:00"))
    assert 46 <= len(e) <= 54
    assert all(a["tipo"] != b["tipo"] for a, b in zip(e, e[1:]))
    assert all(-0.4 < x["altura"] < 2.1 for x in e)
