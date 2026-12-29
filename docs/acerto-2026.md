# Quem acerta a onda da véspera?

**Dá Pra Cair · ES e Baixada Santista · 29 de dezembro de 2026**

O MFWAM teve o menor erro entre os modelos individuais no teste em mar aberto. A média simples dos três modelos da praia piorou o resultado. Dar mais peso ao MFWAM ajudou no ES e atrapalhou em SP. A vantagem geral da mistura foi pequena e pode ser acaso.

O [site](https://surf.dgo.fi/) passou a usar a mistura de menor erro histórico no ES em 29/12, com acompanhamento em separado. Em SP a nota e os avisos mantêm a conta original. Dois picos que dividem uma célula no oceano podem receber ondas bem diferentes.

## Como a mudança chega à praia

Na célula comum de 0,25° e na mesma hora, calculamos a altura significativa em mar aberto com 50% MFWAM, 30% GFS e 20% ECMWF. Dividimos essa altura pela do MFWAM da própria célula. Esse fator multiplica as alturas dos trens do MFWAM no ponto costeiro de maior resolução antes de aplicar o fundo e a direção da praia. Assim, se a mistura aumenta em 5% a altura em mar aberto, os trens crescem 5% na entrada do cálculo. A série na quebra responde de acordo com a física daquele pico.

Os períodos, direções, vento e maré seguem o método anterior. Sem o trio na mesma hora, com altura de referência até 5 cm, fator acima de 2 ou fonte reserva, a conta anterior vale naquela hora. Toda previsão passa pela mesma validação. A comparação experimental 80/20 soma duas estimativas já calculadas na quebra e segue fora da nota.

**Duas verificações acompanham o resultado.**

- Toda segunda às 12h37 de Brasília, o [monitor semanal](https://github.com/diego-gallina/surfcast/actions/workflows/monitor-ondas.yml) avalia o mix fixo de mar aberto contra o MFWAM com as previsões de 24 h e os satélites, separando os estados. Usa até 28 dias a partir de 30/12/2026, com oito dias de atraso. A primeira segunda com datas elegíveis é 11/01/2027. As janelas se sobrepõem. O resumo e o arquivo JSON trazem o erro e a cobertura, sem ajuste automático dos pesos.
- Na praia, o placar **Mix ES × MFWAM** compara a série publicada com o cálculo original congelado na mesma hora, pico e véspera. Guarda os pares mesmo quando faltar GWAM. Horas sem a combinação real ficam fora. O histórico diário também registra os dois valores em centímetros às 6h, 9h, 12h e 16h. A melhora na quebra e nos horizontes além de 24 horas ainda precisa ser medida.

## Ondas em mar aberto

Erro absoluto médio da altura significativa, em cm, com 24 h de antecedência. Menor é melhor. Os pesos foram escolhidos de janeiro a agosto e congelados antes de calcular a tabela de setembro a dezembro. As três colunas usam os mesmos modelos nos mesmos horários de cada comparação.

| Previsão | ES · 35 dias | SP · 7 dias | Conjunto · 42 dias |
|---|---:|---:|---:|
| MFWAM · Météo-France | 13,01 | **13,97** | 13,17 |
| GFS Wave · NOAA | 16,55 | 24,57 | 17,89 |
| GWAM · DWD | 25,62 | 20,00 | 24,68 |
| WAM · ECMWF | 15,96 | 24,26 | 17,34 |
| Média dos três primeiros | 15,15 | 18,57 | 15,72 |
| Mediana dos três primeiros | 14,42 | 16,00 | 14,68 |
| Média dos quatro | 13,98 | 19,97 | 14,98 |
| 80% MFWAM + 20% GFS | 12,24 | 15,63 | 12,81 |
| 50% MFWAM + 30% GFS + 20% ECMWF | **11,64** | 18,51 | **12,79** |

Na busca com passos de 10%, o GWAM recebeu peso zero nas duas misturas. Mesmo assim vale acompanhar como ele se sai em cada praia. O ECMWF entrou na comparação da altura total em mar aberto. A conta de quebra do site usa os três modelos que tratamos por componentes de onda. O GFS direto e o GFS via Open-Meteo contam como um modelo só.

**Quanto confiar na diferença?** O mix 80/20 diminuiu o erro em 0,36 cm no conjunto. Ao reamostrar 17 semanas com reposição 10 mil vezes, o intervalo de 95% da diferença entre os erros foi de −1,45 a +0,74 cm. Com ECMWF foi de −2,39 a +1,81 cm. Nos dois casos cabe uma piora. O teste tem muito mais dias do ES. A amostra paulista é especialmente curta.

## O que deu pra conferir perto de cada pico

Cada linha usa a primeira célula de mar aberto de [grade_reserva.json](../dados/grade_reserva.json) daquele grupo. A coluna de dias mostra o total com observação válida e quantos ficaram no teste. Os erros em cm são só do teste. Outras células ao largo também entram no quadro regional. Um traço indica falta de pares válidos. Nenhuma dessas linhas mede diretamente a arrebentação.

| Picos que dividem a célula | Dias total / teste | MFWAM | GFS | GWAM | ECMWF | Mix 80/20 |
|---|---:|---:|---:|---:|---:|---:|
| Itaúnas, Guaxindiba | 12 / 4 | 8,91 | 9,29 | 9,21 | 9,29 | 5,81 |
| Guriri | 13 / 4 | 9,83 | 16,22 | 20,33 | 13,73 | 8,23 |
| Pontal do Ipiranga | 14 / 4 | 12,52 | 9,72 | 49,22 | 10,22 | 10,92 |
| Povoação, Regência | 0 / 0 | — | — | — | — | — |
| Barra do Sahy, Praia Grande (ES) | 12 / 4 | 20,81 | 41,69 | 51,69 | 12,81 | 18,91 |
| Jacaraípe, Manguinhos, Carapebus, Camburi | 13 / 4 | 13,51 | 27,64 | 31,39 | 12,61 | 11,61 |
| Praia da Costa, Itaparica, Barra do Jucu, Buraco, D’Ulé, Setibão | 0 / 0 | — | — | — | — | — |
| Praia do Morro, Meaípe | 0 / 0 | — | — | — | — | — |
| Ubu, Castelhanos, Iriri, Marataízes | 13 / 6 | 8,30 | 14,43 | 20,63 | 14,00 | 8,03 |
| Piúma, Itaipava | 0 / 0 | — | — | — | — | — |
| Marobá, Praia das Neves | 14 / 5 | 13,14 | 12,84 | 29,24 | 15,24 | 11,86 |
| Riviera, Bertioga, Pernambuco, Enseada, Pitangueiras, Tombo | 0 / 0 | — | — | — | — | — |
| Santos, Itararé | 1 / 1 | 3,30 | 27,30 | 15,30 | 17,30 | 8,10 |
| Praia Grande (SP) | 3 / 2 | 8,40 | 23,50 | 9,50 | 21,40 | 9,80 |

A menor diferença entre as duas misturas no conjunto foi de 0,02 cm. Com tão poucos dias por célula, escolher pesos próprios pelo menor erro dessa tabela e divulgar o mesmo erro como resultado tenderia a exagerar o ganho. O próximo teste é prospectivo.

## Como o placar da praia funciona

1. A cada rodada, o cálculo leva os trens de onda de cada modelo até a quebra com o fundo, a direção e o fator de cada pico. O painel por hora mostra as alturas disponíveis. Se a diferença chegar a duas faixas de tamanho em pelo menos metade das horas da melhor janela regional, a confiança fica no máximo em média. É uma regra de cautela.
2. Na véspera, o servidor salva os três modelos, média, mediana e mix 80/20 pra cada hora das 5h às 18h de Brasília. Dados reaproveitados de rodadas antigas e trios incompletos ficam fora da disputa. Uma previsão salva nunca recebe correções retroativas.
3. A comparação usa o mesmo relato público no mesmo pico, data e hora pros seis candidatos. Vale o último relato elegível por pessoa, pico e dia. Relatos privados, apagados ou ocultos ficam de fora.
4. Em **Relatos → Placar dos modelos**, o erro é a distância entre faixas de tamanho. Prever cintura quando a pessoa viu joelho custa uma faixa. Fazemos a média por dia e depois a média dos dias. Um sábado lotado pesa o mesmo que uma terça. O placar também exibe acertos exatos sobre o total de relatos.
5. Cada placar abre após dez dias distintos com pares completos nos últimos 90 dias. É uma leitura inicial. Relatos são subjetivos e a previsão publicada pode influenciar as respostas.

## Vento com 24 h de antecedência

Erro absoluto médio da velocidade em km/h. Treino nos primeiros 70% dos dias disponíveis por local, teste nos dias seguintes, só horas comuns entre 5h e 18h. Cada hora pesa igual. Pesos em passos de 5%, na ordem ECMWF, GFS e Météo-France.

| Medição | Dias / horas de teste | Média simples | Pesos | Erro com pesos |
|---|---:|---:|---|---:|
| Boia ES-1, Linhares | 24 / 220 | 4,89 | 55 / 20 / 25 | 4,39 |
| Vitória, terra | 35 / 490 | 9,40 | 0 / 0 / 100 | 3,02 |
| Vila Velha, terra | 15 / 190 | 6,12 | 10 / 15 / 75 | 3,27 |
| Bertioga, terra | 52 / 728 | 3,94 | 30 / 70 / sem dados | 3,98 |

Na boia, o ajuste usou 739 horas de 7 de agosto a 3 de outubro. De 4 a 27 de outubro, a mistura reduziu o erro em 10,1% contra a média simples. O ECMWF sozinho terminou melhor ainda, com 4,15 km/h, mas tinha perdido pra mistura no treino. As estações do INMET ficam em terra e os modelos foram consultados em células marítimas. A diferença de exposição afeta a comparação. Em Bertioga só dois modelos tinham dados. Esses testes não medem acerto de direção nem justificam aplicar os pesos em todo o litoral.

## Fontes e reprodução

Usamos [previsões anteriores do Open-Meteo](https://open-meteo.com/en/docs/previous-runs-api) e [Marine](https://open-meteo.com/en/docs/marine-weather-api), na série `previous_day1`. A antecedência de 24 h serve de referência histórica. O horário em que o site salva a previsão da véspera produz antecedências diferentes ao longo do dia.

Os [altímetros da NOAA CoastWatch](https://coastwatch.noaa.gov/cwn/products/along-track-significant-wave-height-wind-speed-and-sea-level-anomaly-multiple-altimeters.html) forneceram 4.893 medidas em 171 dias de 206 arquivos de Jason-3 e Sentinel-3A, 3B e 6A. Usamos as [passagens listadas](../ferramentas/satelite/passagens.txt), sem supor cobertura diária completa. A costa inclui ilhas de [OpenStreetMap](https://www.openstreetmap.org/copyright). Vento observado pelo [SiMCosta](https://simcosta.furg.br/) e [INMET](https://portal.inmet.gov.br/dadoshistoricos/).

- Recorte de 1º de janeiro a 28 de dezembro de 2026, UTC. Cada medida fica a pelo menos 15 km da costa e entra uma vez na mais próxima de 24 células, a no máximo 15 km do centro. Exigimos três ou mais medidas em até dois minutos na mesma passagem, com mediana da altura e horário arredondado pra hora cheia mais próxima. O filtro espacial reduz contaminação costeira, mas não garante qualidade individual.
- Só entram pares com quatro previsões válidas. De 193 pares em 111 dias, 126 em 69 dias serviram pro ajuste e 67 em 42 dias pro teste a partir de setembro. Cada dia pesa igual. Ao variar a distância mínima da costa pra 10 ou 20 km ou reduzir o raio a 12 km, a vantagem do mix 80/20 ficou entre 0,51 e 0,72 cm.
- Rode na raiz, com uma pasta externa pro material bruto. Sem `--baixar`, os scripts usam os arquivos locais. A extração dos satélites é separada da rotina do site. Os arquivos públicos podem ser revisados pelos provedores.

```sh
python -m pip install -r ferramentas/requirements.txt
python ferramentas/satelite/extrai_satelite.py --pasta ../prova-mar --baixar
python ferramentas/satelite/confere_24h.py ../prova-mar --baixar
python ferramentas/confere_vento_24h.py ../prova-mar --baixar
```
