"""Seleciona as fontes sem misturar datas ou substituir uma praia boa por causa de outra."""
from collections import Counter
from datetime import timedelta

from . import fontes as f, nomads


def _consulta(nome, funcao):
    # A API pode devolver HTTP 200 com JSON de erro ou campos cortados.
    try:
        return funcao()
    except (TypeError, KeyError, IndexError, ValueError, AttributeError, OverflowError) as e:
        raise f.FonteFora(f"{nome} devolveu dados incompletos: {e}") from e


def _reservas(modelo, locais, horas):
    extras = ["swell_wave_peak_period", "wind_wave_peak_period"] if modelo == f.GWAM else []
    dados = f._lista(f.busca(f.MARINHA, {**f._pontos(sorted(locais)), "timezone": "America/Sao_Paulo",
                       "forecast_days": len(horas) // 24, "cell_selection": "nearest",
                       "hourly": ",".join(f.CAMPOS_MAR + extras), "models": modelo}, 1))
    resultado = {}
    for d in dados:
        q = (round(d["latitude"], 4), round(d["longitude"], 4))
        if q not in locais:
            continue
        h = d["hourly"]
        for k in extras:
            if not isinstance(h.get(k), list) or len(h[k]) != len(horas) or any(
                v is not None and (not isinstance(v, (float, int)) or not 0 <= v <= 35) for v in h[k]
            ):
                h.pop(k, None)
        resultado[q] = h
    return resultado


class Rodada:
    """Compartilha um único download direto da NOAA entre ondas, vento e mapa."""
    def __init__(self, agora, dias, horarios):
        self.agora, self.dias, self.horarios = agora, dias, horarios
        inicio = agora.astimezone(f.LOCAL).replace(hour=0, minute=0, second=0, microsecond=0)
        self.horas = [(inicio + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M") for i in range((dias+1)*24)]
        self.direto = None
        self.tentou_noaa = False
        self.consultados = {}

    def _noaa(self):
        if not self.tentou_noaa:
            self.tentou_noaa = True
            self.direto = nomads.baixa(self.agora, self.dias)
        if not self.direto:
            raise f.FonteFora("NOMADS já falhou nesta rodada")
        return self.direto

    def _grade(self, modelo, locais):
        cache = self.consultados.setdefault(modelo, {})
        faltam = locais.difference(cache)
        if faltam:
            cache.update(dict.fromkeys(faltam))
            dados = _consulta(modelo, lambda: _reservas(modelo, faltam, self.horas))
            cache.update({q: h for q, h in dados.items() if isinstance(h, dict)
                          and f._mar_valido(h, self.horas, self.dias)})
        return {q: h for q, h in cache.items() if h}

    def alternativas(self, pontos, reserva, mar):
        """Duas buscas em lote. Nenhuma delas condiciona a publicação da previsão principal."""
        if mar.get("velho") or mar["horas"] != self.horas or self.tentou_noaa:
            return {}
        saida = {}
        for modelo in (f.GFS, f.GWAM):
            try:
                locais = {q for p in pontos for q in reserva[p]}
                dados = self._grade(modelo, locais)
                serie = []
                for p in pontos:
                    q = next((q for q in reserva[p] if q in dados), None)
                    serie.append(f.ponto_mar(q, dados[q], reserva[p][q], modelo) if q else None)
                saida[modelo] = serie
            except f.FonteFora as e:
                print(f"  comparação: {modelo} indisponível: {e}")
        return saida

    def ondas(self, pontos, grade, reserva):
        """MFWAM primeiro. Cada rodada de reserva consulta só os pontos que ainda faltam."""
        try:
            mar = _consulta("MFWAM", lambda: f.ondas(pontos, self.dias + 1, grade, parcial=True))
            if mar["horas"] != self.horas or len(mar["pontos"]) != len(pontos):
                raise f.FonteFora("MFWAM fora da data ou com pontos faltando")
        except f.FonteFora as e:
            print(f"  ondas: {e}")
            mar = {"horas": self.horas, "pontos": [None] * len(pontos)}

        for modelo in (f.GFS, f.GWAM, f.NOAA):
            faltam = [i for i, d in enumerate(mar["pontos"]) if d is None]
            if not faltam:
                break
            locais = {q for i in faltam for q in reserva[pontos[i]]}
            try:
                if modelo == f.NOAA:
                    dados = self._noaa().ondas(locais, self.horas)
                    bons = {q: h for q, h in dados.items() if f._mar_valido(h, self.horas, self.dias)}
                else:
                    bons = self._grade(modelo, locais)
                cobertos = 0
                for i in faltam:
                    opcoes = reserva[pontos[i]]
                    q = next((q for q in opcoes if q in bons), None)
                    if q is not None:
                        mar["pontos"][i] = f.ponto_mar(q, bons[q], opcoes[q], modelo)
                        cobertos += 1
                print(f"  ondas: {f.FONTES[modelo]} cobriu {cobertos} de {len(faltam)} pontos pendentes")
            except f.FonteFora as e:
                print(f"  ondas: {modelo} indisponível: {e}")

        if None in mar["pontos"]:
            raise f.FonteFora(f"Sem cobertura válida em {mar['pontos'].count(None)} pontos mesmo com as reservas")
        modelos = Counter(p["modelo"] for p in mar["pontos"])
        mar["fonte"] = ", ".join(f.FONTES[m] for m in f.FONTES if m in modelos)
        mar["reserva"] = set(modelos) != {f.MFWAM}
        mar["modelo"] = modelos.most_common(1)[0][0]
        # O instante de um modelo não representa uma composição de várias rodadas.
        if len(modelos) > 1:
            mar.pop("rodada", None)
        elif f.NOAA in modelos:
            mar["rodada"] = self.direto.rodada
        return mar

    def _vento(self, funcao, pontos):
        ar = _consulta("vento", funcao)
        if ar["horas"] != self.horas or len(ar["pontos"]) != len(pontos):
            raise f.FonteFora("Vento fora da data ou com pontos faltando")
        for p in ar["pontos"]:
            # A MET Norway começa na hora da busca. Não exige dados passados,
            # mas não deixa buracos nas horas que ainda vão entrar na nota.
            agora = self.agora.astimezone(f.LOCAL).hour
            if any(p["kmh"][i] is None or not 0 <= p["kmh"][i] < 350 or
                   p["dir"][i] is None or not 0 <= p["dir"][i] <= 360
                   for i in range(agora, 24 * self.dias) if 5 <= i % 24 <= 18):
                raise f.FonteFora("Vento incompleto nas próximas horas")
        return ar

    def ventos(self, pontos):
        funcoes = [lambda: f.vento_openmeteo(pontos, self.dias + 1)]
        if self.direto:
            funcoes.append(lambda: self.direto.vento(pontos, self.horas))
        funcoes.append(lambda: f.vento_noruega(pontos, self.dias + 1))
        if not self.tentou_noaa:
            funcoes.append(lambda: self._noaa().vento(pontos, self.horas))
        return [lambda fn=fn: _consulta("vento", lambda: self._vento(fn, pontos)) for fn in funcoes]

    def _largo(self, modelo, pontos):
        if modelo == f.NOAA:
            largo = self.direto.largo(pontos, self.horas, self.horarios)
        else:
            largo = f.mar_aberto(pontos, self.dias + 1, self.horarios, modelo)
        esperadas = [t for i, t in enumerate(self.horas[:24*self.dias]) if i % 24 in self.horarios]
        if largo["horas"][:len(esperadas)] != esperadas:
            raise f.FonteFora("Mapa fora da data")
        bons = [p for p in largo["pontos"] if all(
            p["h"][i] is not None and 0 <= p["h"][i] < 30 and
            p["t"][i] is not None and 0 < p["t"][i] < 35 and
            p["dir"][i] is not None and 0 <= p["dir"][i] <= 360 for i in range(len(esperadas)))]
        if len(bons) < .7 * len(pontos):
            raise f.FonteFora("Mapa com pouca cobertura")
        largo["pontos"] = bons
        return largo

    def mapas(self, pontos, mar):
        # Não baixa os 42 recortes apenas pro desenho. Reaproveita se já foram necessários.
        modelos = dict.fromkeys((mar.get("modelo", f.MFWAM), f.MFWAM, f.GFS, f.GWAM, f.NOAA))
        return [lambda m=m: _consulta(m, lambda: self._largo(m, pontos))
                for m in modelos if m != f.NOAA or self.direto]
