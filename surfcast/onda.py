"""Do mar aberto até a arrebentação.

O modelo global dá, num ponto a alguns quilômetros da costa, até três trens de onda (dois
swells e a vaga do vento), cada um com altura, período e direção. Aqui cada trem é levado
até a praia separadamente:

1. O fluxo de energia no ponto vira a altura equivalente em água profunda.
2. A tabela de alcance da praia (dados/alcance.json) diz quanto dessa altura chega, para
   aquele período e aquela direção. Ela vem do traçado de raios sobre o fundo e a costa
   reais: ferramentas/alcance.py.
3. O empinamento até a quebra segue Komar e Gaughan (1972), Hb = 0,39 g^(1/5) (T H²)^(2/5).
   Os trens somam pelo fluxo de energia, que é o que se conserva até a quebra.
4. Vaga curta de vento mexe o mar mas não dá onda para surfar: abaixo de 6 s de pico um trem
   conta cada vez menos, e com 3,5 s não conta nada.
"""
from __future__ import annotations

import math

G = 9.81
KG = 0.39 * G ** 0.2


def comprimento(T: float, h: float) -> float:
    """Comprimento de onda (m) na profundidade h, pela relação de dispersão linear."""
    w2 = (2 * math.pi / T) ** 2 / G
    k = w2 / math.sqrt(math.tanh(max(w2 * h, 1e-9)))
    for _ in range(30):
        th = math.tanh(k * h)
        passo = (k * th - w2) / (th + k * h * (1 - th * th))
        k -= passo
        if abs(passo) < 1e-10:
            break
    return 2 * math.pi / k


def velocidades(T: float, h: float) -> tuple[float, float]:
    """(velocidade de fase, velocidade de grupo) em m/s."""
    L = comprimento(T, h)
    c, kh = L / T, 2 * math.pi * h / L
    return c, c * 0.5 * (1 + (2 * kh / math.sinh(2 * kh) if kh < 50 else 0.0))


def altura_profunda(H: float, T: float, h: float) -> float:
    """Altura equivalente em água profunda, com o mesmo fluxo de energia que H na profundidade h."""
    return H * math.sqrt(velocidades(T, h)[1] / (G * T / (4 * math.pi)))


def quebra(fluxo: float) -> float:
    """Altura significativa na quebra a partir da soma de T·H² (H já em água profunda e já reduzida)."""
    return KG * max(fluxo, 0.0) ** 0.4


class Alcance:
    """Fração da altura que chega à praia, por período de pico e direção de onde a onda vem."""

    def __init__(self, periodos: list[float], tabela: list[list[float]]):
        self.T, self.tab, self.passo = periodos, tabela, 360 / len(tabela[0])

    def __call__(self, T: float, direcao: float) -> float:
        P = self.T
        T = min(max(T, P[0]), P[-1])
        i = max(0, min(len(P) - 2, sum(1 for p in P if p <= T) - 1))
        a = (T - P[i]) / (P[i + 1] - P[i])
        g = (direcao % 360) / self.passo
        j = int(g) % len(self.tab[0])
        b = g - int(g)
        k = (j + 1) % len(self.tab[0])
        linha = lambda t: t[j] * (1 - b) + t[k] * b  # noqa: E731
        return linha(self.tab[i]) * (1 - a) + linha(self.tab[i + 1]) * a


def periodos_de_pico(trens: list[dict], periodo_total: float | None) -> None:
    """Usa o período de pico (Tp) publicado pelo GWAM ou estima a partir das médias.

    O modelo dá o período médio de cada trem e o período de energia do mar todo. A razão entre
    este e a média dos trens corrige a definição, hora a hora; o fator 1,02 fecha com a boia
    ES-1 de Linhares (ago/2023 a mar/2024): viés de 0,0 s e erro típico de 1,5 s.
    """
    e = sum(t["h"] ** 2 for t in trens)
    if not e:
        return
    media = sum(t["h"] ** 2 * t["t"] for t in trens) / e
    c = periodo_total / media if periodo_total and media > 0 else 1.25
    c = min(1.5, max(1.0, c))
    for t in trens:
        t["tp"] = t.get("tp_fonte") or 1.02 * c * t["t"]


def surfavel(tp: float) -> float:
    return min(1.0, max(0.0, (tp - 3.5) / 2.5))


def na_praia(trens: list[dict], periodo_total: float | None, alcance: Alcance, prof_ponto: float, fator: float = 1.0) -> dict:
    """Leva os trens até a praia. Cada trem: {h, t, dir}. Devolve a altura na quebra e o trem que manda."""
    trens = [dict(t) for t in trens if t["h"] and t["h"] > 0.02 and t["t"] and t["t"] > 0.5 and t["dir"] is not None]
    periodos_de_pico(trens, periodo_total)
    fluxo = 0.0
    for t in trens:
        h0 = altura_profunda(t["h"], t["tp"], prof_ponto)
        t["chega"] = alcance(t["tp"], t["dir"])
        t["fluxo"] = surfavel(t["tp"]) * t["tp"] * (h0 * t["chega"]) ** 2
        t["hb"] = fator * quebra(t["fluxo"])
        fluxo += t["fluxo"]
    if not trens or fluxo <= 0:
        return {"hb": 0.0, "tp": None, "dir": None, "trens": trens}
    manda = max(trens, key=lambda t: t["fluxo"])
    return {
        "hb": fator * quebra(fluxo),
        "tp": sum(t["tp"] * t["fluxo"] for t in trens) / fluxo,
        "dir": manda["dir"],
        "manda": trens.index(manda),
        "trens": trens,
    }
