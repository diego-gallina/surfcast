"""Frases em português, sempre a partir dos números. O mesmo dado gera sempre a mesma frase."""
from __future__ import annotations

from .nota import angulo

RUMOS = ["norte", "nordeste", "leste", "sudeste", "sul", "sudoeste", "oeste", "noroeste"]
CORPO = [(0.3, "quase lisa"), (0.5, "na canela"), (0.75, "no joelho"), (1.1, "na cintura"), (1.45, "no peito"), (1.65, "no ombro"), (2.0, "na cabeça"), (2.8, "passando da cabeça"), (99, "dobrando a cabeça")]
DIAS = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"]


def rumo(graus: float) -> str:
    return RUMOS[int((graus + 22.5) % 360 // 45)]


def virgula(x: float, casas: int = 1) -> str:
    return f"{x:.{casas}f}".replace(".", ",")


def faixa(hb: float) -> tuple[float, float]:
    """Da onda comum à série. Pela distribuição de Rayleigh, a onda média tem 0,63 da altura significativa."""
    return round(0.63 * hb, 1), round(hb, 1)


def tamanho(hb: float) -> str:
    a, b = faixa(hb)
    if b < 0.3:
        return "menos de 30 cm"
    return f"{virgula(b)} m" if a == b else f"{virgula(a)} a {virgula(b)} m"


def corpo(hb: float) -> str:
    return next(n for lim, n in CORPO if hb < lim)


def horario(ini: int, fim: int) -> str:
    return f"às {ini}h" if ini == fim else f"das {ini}h às {fim}h"


def rapido(ini: int, fim: int) -> str:
    return f"às {ini}h" if ini == fim else f"{ini}h às {fim}h"


def vento_do_dia(horas: list[dict]) -> str:
    """Resumo do vento nas horas de luz: rumo, força e se muda da manhã para a tarde."""
    h = [x for x in horas if x["kmh"] is not None and x["vdir"] is not None]
    if not h:
        return "Sem dado de vento."
    manha, tarde = [x for x in h if x["h"] < 11], [x for x in h if x["h"] >= 13]
    med = lambda l: sum(x["kmh"] for x in l) / len(l)  # noqa: E731
    meio = lambda l: l[len(l) // 2]["vdir"]  # noqa: E731
    if manha and tarde and (abs(med(manha) - med(tarde)) >= 7 or angulo(meio(manha), meio(tarde)) >= 60):
        a, b = rumo(meio(manha)), rumo(meio(tarde))
        troca = f"{b} de {round(med(tarde))} km/h" if a != b else f"{round(med(tarde))} km/h"
        return f"Vento {a} de {round(med(manha))} km/h de manhã e {troca} à tarde."
    return f"Vento {rumo(meio(h))} de {round(med(h))} km/h o dia todo."


EFEITO = {
    "calmo": "quase sem vento",
    "terral": "terral alisando",
    "terral de lado": "terral meio de lado",
    "lateral": "vento de lado",
    "maral de lado": "maral meio de lado",
    "maral": "maral bagunçando",
}


def maiuscula(s: str) -> str:
    return s[:1].upper() + s[1:]


def da_praia(j: dict) -> str:
    """Onda, ondulação, vento e maré da melhor janela, em frases curtas."""
    onda = "Quase liso, menos de 30 cm" if faixa(j["hb"])[1] < 0.3 else f"Série {corpo(j['hb'])}, {tamanho(j['hb'])}"
    mare = {"alta": "cheia", "baixa": "seca"}.get(j["mare"], j["mare"])
    return f"{onda}. Ondulação de {rumo(j['dir'])}, {round(j['tp'])} s. {maiuscula(EFEITO[j['vento']])}, {round(j['kmh'])} km/h. Maré {mare}."


# como cada nome pede: "em Ubu, pra Ubu", "na Riviera, pra Riviera", "no Tombo, pro Tombo"
LIGA = {"": ("em", "pra"), "a": ("na", "pra"), "o": ("no", "pro")}


def manchete(quando: str, praia: str, j: dict | None, artigo: str = "") -> str:
    """Curta e falada, do jeito que se manda no grupo."""
    em, pra = LIGA[artigo]
    if j is None or j["nota"] < 2:
        return f"{quando} não tem onda"
    h = rapido(j["ini"], j["fim"])
    if j["nota"] < 4:
        return f"{quando} tá fraco. Menos ruim {em} {praia}, {h}"
    if j["nota"] < 6:
        return f"{quando} dá pra brincar {em} {praia}, {h}"
    if j["nota"] < 7.5:
        return f"{quando} vale ir {pra} {praia}, {h}"
    if j["nota"] < 9:
        return f"{quando} tá muito bom {em} {praia}, {h}"
    return f"{quando} tá clássico {em} {praia}, {h}"


def descreve(olha: float, direcoes: list[float], media: list[float]) -> tuple[str, str]:
    """(como é a praia, quanto confiar), a partir do que a conta de raios achou."""
    topo = max(media)
    boas = [d for d, v in zip(direcoes, media) if v >= 0.85 * topo]
    # percorre o arco bom sem se perder na volta do norte
    boas.sort(key=lambda d: (d - olha + 180) % 360)
    de, ate = rumo(boas[0]), rumo(boas[-1])
    arco = f"a ondulação de {de}" if de == ate else f"ondulação de {de} a {ate}"
    sobre = f"Praia virada pra {rumo(olha)}. Pega melhor {arco}. O terral aqui é o vento de {rumo(olha + 180)}."
    certeza = "Praia aberta: aqui a conta costuma acertar mais." if topo >= 0.85 else "Praia abrigada: a onda contorna ponta e ilha pra entrar. O tamanho pode errar mais."
    return sobre, certeza
