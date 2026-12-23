# Surfcast ES

Previsão de surf praia a praia em Anchieta e Guarapari: **Castelhanos, Ubu, Meaípe, Setibão e D’Ulé**. Atualiza sozinha uma vez por dia e responde o que interessa: onde cair, a que horas, e por quê.

Os sites de previsão mostram o mar aberto, e há guia que põe todas essas praias olhando para leste. Não é assim: Ubu e Meaípe olham para o sul, e por isso o vento nordeste, o mais comum da região, ali é terral. Este projeto leva a onda do mar aberto até cada praia, contando a costa, as ilhas e o fundo.

## Ver no seu computador

Precisa só de Python 3.10 ou mais novo. Nada para instalar.

```bash
python3 -m surfcast
```

```bash
python3 -m http.server 8000 --directory site
```

Depois abra http://localhost:8000. O primeiro comando busca os dados e escreve a previsão; o segundo mostra o site.

## Como a conta é feita

1. **Mar aberto.** O modelo MFWAM, da Météo-France, separa o mar em até três trens: dois swells e a vaga do vento, cada um com altura, período e direção.
2. **Até a praia.** Cada trem é levado por raios que curvam no raso e morrem quando batem em terra. O resultado, por período e direção, fica em `dados/alcance.json`.
3. **Quebra.** A altura na arrebentação segue Komar e Gaughan (1972). Vaga com menos de 6 s conta cada vez menos, porque mexe o mar mas não dá onda.
4. **Vento.** Média de ECMWF, GFS e Météo-France, classificada pelo ângulo com a praia. Se a fonte principal recusar, entra a MET Norway.
5. **Maré.** Calculada aqui mesmo, com 31 componentes ajustadas à tábua da Marinha para Ubu.
6. **Nota.** Tamanho (4), período (3) e vento (3) somam 10. Onde a preferência de maré é conhecida, ela também entra. A régua é a do ES: "clássico" sai em cerca de 13 dias por ano em D’Ulé e 3 em Ubu.

## O que já foi provado

| O quê | Contra o quê | Resultado |
|---|---|---|
| Altura em mar aberto | Boia ES-1, 2.253 horas | Erro médio de 11 cm, viés de −2 cm |
| Período de pico | Boia ES-1, 2.046 horas | Sem viés, erro típico de 1,5 s |
| Vento | Boia ES-1, 5.394 horas | Erro típico de 4,8 km/h, 28% menor que o do GFS |
| Maré | Tábua da Marinha, 3 meses fora do ajuste | 3,4 min e 1 cm em média |
| Raios | Lei de Snell em fundo plano inclinado | Diferença de 0,0001 no seno do ângulo |

`python3 ferramentas/confere_boia.py` refaz as provas da boia.

**O que falta provar:** o tamanho da onda na areia. Ninguém mede onda nessas praias. Uma pista a favor: a ressaca [noticiada em Anchieta](https://eshoje.com.br/espirito-santo/2026/07/marinha-alerta-para-ventos-fortes-e-mar-agitado-no-es/) em 14 e 15 de julho de 2026 sai na reconstituição como o 20º maior dia entre 1.816. A prova de verdade vem de quem cai: use **Contar como estava o mar**, no site.

## Ajustar

Tudo que é de cada praia está em `dados/praias.json`:

- `fator`: multiplica o tamanho calculado. Se Castelhanos sempre quebra menor que o previsto, ponha `"fator": 0.8`.
- `mare`: a maré que o pico pede. `centro` vai de 0 (seca) a 1 (cheia).
- `sobre`, `certeza` e `camera`: os textos e o link da câmera.

As curvas da nota ficam em `surfcast/nota.py`.

### Incluir uma praia

1. Ponha o contorno dela, do OpenStreetMap, em `dados/litoral.json`, dentro de `praias`.
2. Acrescente a entrada em `dados/praias.json`. `ponto_modelo` é o ponto do MFWAM mais próximo com mar aberto à frente.
3. Refaça as tabelas:

```bash
pip install -r ferramentas/requirements.txt && python3 ferramentas/alcance.py && python3 ferramentas/mapa.py && python3 ferramentas/clima.py
```

## Publicar e atualizar todo dia

`.github/workflows/previsao.yml` roda às 5h07 de Brasília, grava a previsão no repositório e publica o site. O agendamento só vale no ramo principal. Para o site ir ao ar, ligue uma vez em **Settings > Pages > Source: GitHub Actions**.

## Testes

```bash
python3 -m pytest -q testes
```

```bash
node --test testes/mar.test.mjs
```

## Limites

- As provas valem para as primeiras horas da previsão. Dali em diante o erro cresce, e a linha "Confiança" do site mostra isso.
- O mapa de fundo tem células de 450 m. Laje e banco de areia não aparecem.
- Meaípe é a mais incerta, por causa da ponta e da laje na frente.
- "Setiba" aqui é o **Setibão**: a enseada central de Setiba é cercada de pedras e quase não tem onda.
- O Open-Meteo gratuito é só para uso não comercial. Com anúncio ou assinatura, precisa do plano pago.
- Não use para navegação.

## Créditos

Dados: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), [MET Norway](https://api.met.no/) (CC BY 4.0), [SiMCosta](https://simcosta.furg.br/), [Marinha do Brasil](https://www.marinha.mil.br/chm/tabuas-de-mare), [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL) e [GEBCO 2020](https://www.gebco.net/). Fontes: Caprasimo e Figtree (OFL).

O código é próprio. Serviram de inspiração [Fish Forecast](https://github.com/TutubanaS/surf-calendar-plugin), [Refract](https://github.com/igorjba/refract) e [OlhaOnda](https://github.com/JayGovinda13/olhaonda).
