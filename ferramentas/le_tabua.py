"""Lê o PDF de uma tábua de marés da Marinha e devolve as preamares e baixa-mares do ano.

Uso: python ferramentas/le_tabua.py tabua.pdf saida.json     (precisa do pdftotext, do pacote poppler)

A página tem quatro meses, cada um em duas colunas. O texto sai com a posição de cada número;
as horas (quatro dígitos) definem as colunas, a altura é o decimal ao lado e o dia, o par de
dígitos à esquerda.
"""
import json
import re
import subprocess
import sys
from datetime import datetime


def le(pdf: str) -> tuple[str, float, list[tuple[str, float]], tuple[float, float]]:
    texto = subprocess.run(["pdftotext", "-layout", "-l", "1", pdf, "-"], capture_output=True, text=True, check=True).stdout
    nome = re.search(r"(.+?) \(ESTADO D[AEO]", texto).group(1).strip()
    ano = int(re.search(r"\) - (\d{4})", texto).group(1))
    medio = float(re.search(r"Nível Médio\s+(\d\.\d+)", texto).group(1))
    grau = [int(g) + (int(m) + int(d) / 10) / 60 for g, m, d in re.findall(r"(\d+)°\s*(\d+)'\.(\d)", texto)[:2]]
    fora = []
    for pagina in (1, 2, 3):
        html = subprocess.run(["pdftotext", "-bbox", "-f", str(pagina), "-l", str(pagina), pdf, "-"], capture_output=True, text=True, check=True).stdout
        w = [(float(x), float(y), t) for x, y, t in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>([^<]*)</word>', html) if float(y) > 90]
        horas = [p for p in w if re.fullmatch(r"([01]\d|2[0-3])[0-5]\d", p[2])]
        alturas = [p for p in w if re.fullmatch(r"-?\d\.\d\d", p[2])]
        dias = [p for p in w if re.fullmatch(r"\d\d", p[2])]
        colunas = []
        for x in sorted(p[0] for p in horas):
            if colunas and x - colunas[-1][-1] < 15:
                colunas[-1].append(x)
            else:
                colunas.append([x])
        if len(colunas) != 8:
            raise ValueError(f"página {pagina}: esperava 8 colunas, achei {len(colunas)}")
        for i, c in enumerate(colunas):
            mes = (pagina - 1) * 4 + 1 + i // 2
            ds = sorted((d for d in dias if min(c) - 30 < d[0] < min(c)), key=lambda d: d[1])
            for h in (h for h in horas if min(c) - 1 <= h[0] <= max(c) + 1):
                alt = [a for a in alturas if abs(a[1] - h[1]) < 3 and 0 < a[0] - h[0] < 45]
                dia = [d for d in ds if d[1] <= h[1] + 4]
                if len(alt) != 1 or not dia:
                    raise ValueError(f"página {pagina}, mês {mes}: não casei a hora {h[2]}")
                fora.append((datetime(ano, mes, int(dia[-1][2]), int(h[2][:2]), int(h[2][2:])).isoformat(), float(alt[0][2])))
    fora.sort()
    sem = sum((b[1] - a[1]) * (c[1] - b[1]) > 0 for a, b, c in zip(fora, fora[1:], fora[2:]))
    # em porto de maré irregular, como Santos, a tábua traz alguns repiques; muitos indicam leitura errada
    if sem > 0.01 * len(fora):
        raise ValueError(f"{sem} marés fora da alternância alta e baixa: leitura suspeita")
    return nome, medio, fora, (round(-grau[0], 4), round(-grau[1], 4))


if __name__ == "__main__":
    nome, medio, marés, onde = le(sys.argv[1])
    print(f"{nome}: {len(marés)} marés, nível médio {medio} m, em {onde}")
    if len(sys.argv) > 2:
        with open(sys.argv[2], "w") as f:
            json.dump(marés, f)
