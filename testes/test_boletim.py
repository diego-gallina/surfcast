import json
from ferramentas.boletim import ARQUIVO, boletim


def test_boletim():
    p = json.loads(ARQUIVO.read_text(encoding="utf-8"))
    for dia in p["dias"]:
        linhas = boletim(p, dia["data"]).splitlines()
        assert len(linhas) == 5
        assert linhas[1].startswith("ES ·") and linhas[2].startswith("Baixada ·")
        assert linhas[-1] == "https://surf.dgo.fi/"

        for uf, nome in [("ES", "ES"), ("SP", "Baixada")]:
            local = boletim(p, dia["data"], uf).splitlines()
            assert len(local) == 4 and local[1].startswith(nome + " ·")
            melhor = p["estados"][uf][p["dias"].index(dia)].get("melhor")
            if melhor:
                assert local[-1] == "https://surf.dgo.fi/#" + melhor
