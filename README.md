# Dá Pra Cair

Previsão de surf praia a praia em **38 praias**: o litoral do Espírito Santo de Itaúnas a Presidente Kennedy, e a Baixada Santista. Responde o que todo mundo pergunta antes de sair de casa: dá pra cair? Onde, a que horas e por quê.

- **No ar:** https://surf.dgo.fi/
- **Boletim:** `python ferramentas/boletim.py` lê o dia de Brasília e imprime até cinco linhas. O envio no WhatsApp é manual.

O que tem: mapa navegável com as setas da ondulação, satélite, nota por hora e por dia, bússola da praia (de onde vem a onda, pra onde vai e de que lado sopra o vento), câmeras, praias guardadas, e relatos de quem caiu, com login do Google.

Quem for continuar o projeto, pessoa ou IA, comece por [AGENTS.md](AGENTS.md).

| Região | Praias |
|---|---|
| Extremo norte | Itaúnas, Guaxindiba, Guriri |
| Rio Doce | Pontal do Ipiranga, Povoação, Regência |
| Aracruz e Serra | Barra do Sahy, Praia Grande, Jacaraípe, Manguinhos, Carapebus |
| Vitória e Vila Velha | Camburi, Praia da Costa, Itaparica, Barra do Jucu, Buraco |
| Guarapari e Anchieta | D’Ulé, Setibão, Praia do Morro, Meaípe, Ubu, Castelhanos, Iriri |
| Litoral sul | Piúma, Itaipava, Marataízes, Marobá, Praia das Neves |
| Baixada Santista (SP) | Riviera, Bertioga, Pernambuco, Enseada, Pitangueiras, Tombo, Santos, Itararé, Praia Grande |

Os sites de previsão mostram o mar aberto, e há guia que põe praias daqui todas olhando pra leste. Não é assim: Ubu e Meaípe olham pro sul, e por isso o vento nordeste, o mais comum da região, ali é terral. Este projeto leva a onda do mar aberto até cada praia, contando a costa, as ilhas e o fundo.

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

1. **Mar aberto.** O modelo MFWAM, da Météo-France, separa o mar em até três trens de onda, dois swells e a vaga do vento, cada um com altura, período e direção. Se a grade mudar ou faltar cobertura, a busca tenta pontos próximos no mar, de frente pras praias, com profundidades conferidas na carta. As opções ficam em `dados/grade_ondas.json`.
2. **Até a praia.** Cada trem é levado por raios que curvam no raso e morrem quando batem em terra. O resultado, por período e direção, fica em `dados/alcance.json`.
3. **Quebra.** A altura na arrebentação segue Komar e Gaughan (1972). Vaga com menos de 6 s conta cada vez menos, porque mexe o mar mas não dá onda.
4. **Vento.** Média de ECMWF, GFS e Météo-France, classificada pelo ângulo com a praia. Se faltar vento, usamos a MET Norway e a NOAA direta como reservas. Quando a NOAA já veio junto com as ondas, ela entra antes da MET Norway.
5. **Maré.** Calculada aqui mesmo, com 31 componentes ajustadas às tábuas da Marinha para Barra do Riacho, Tubarão, Ubu e Santos. Do Pontal do Ipiranga para o norte, onde não há tábua, vale a de Barra do Riacho com fator e atraso tirados de um modelo de nível do mar: em Itaúnas a maré é quase o dobro.
6. **Nota.** Tamanho (4), período (3) e vento (3) somam 10. Onde a preferência de maré é conhecida, ela também entra. A régua é a do ES, usada também em SP: "clássico" sai em cerca de 13 dias por ano em D’Ulé e 3 em Ubu.

## O que já foi provado

| O quê | Contra o quê | Resultado |
|---|---|---|
| Altura em mar aberto | Boia ES-1, 2.253 horas | Erro médio de 11 cm, viés de −2 cm |
| Período de pico | Boia ES-1, 2.046 horas | Sem viés, erro típico de 1,5 s |
| Vento | Boia ES-1, 5.394 horas | Erro típico de 4,8 km/h, 28% menor que o do GFS |
| Maré no ES | Tábuas da Marinha, 3 meses fora do ajuste | 3 a 4 min e 1 cm em média |
| Maré em Santos | Tábua da Marinha, 3 meses fora do ajuste | 12 min e 2 cm em média |
| Raios | Lei de Snell em fundo plano inclinado | Diferença de 0,0001 no seno do ângulo |

`python3 ferramentas/confere_boia.py` refaz as provas da boia.

### Qual modelo chega mais perto?

Abra a comparação na leitura por hora. MFWAM, GFS Wave e GWAM passam pelo cálculo de cada pico. O site mostra o tamanho da série de cada um, a média, a mediana e uma mistura em teste com 80% de MFWAM e 20% de GFS. Se a diferença chegar a duas faixas de tamanho em pelo menos metade da melhor janela regional, a confiança fica no máximo em média.

**No ES**, a série usada na nota, nas janelas e nos avisos leva em conta a combinação que teve menor erro no [teste em mar aberto](docs/acerto-2026.md). O Mix ES usa 50% MFWAM, 30% GFS e 20% ECMWF na altura significativa. Ele preserva o detalhe costeiro, os períodos e as direções do MFWAM. Na Baixada Santista segue valendo a conta de antes. O vento não mudou.

Em **Relatos → Placar dos modelos**, a comparação do Mix ES com o MFWAM usa só as horas em que os dois estavam disponíveis na véspera. É independente do placar dos seis candidatos, que exige também o GWAM. Cada placar abre com dez dias distintos de comparação no pico nos últimos 90 dias. A [conferência semanal com satélites](https://github.com/diego-gallina/surfcast/actions/workflows/monitor-ondas.yml) acompanha a altura em mar aberto por estado, sem alterar os pesos.

**O que falta provar:** o tamanho da onda na areia. Ninguém mede onda nessas praias. Uma pista a favor: a ressaca [noticiada em Anchieta](https://eshoje.com.br/espirito-santo/2026/07/marinha-alerta-para-ventos-fortes-e-mar-agitado-no-es/) em 14 e 15 de julho de 2026 sai na reconstituição como o 20º maior dia entre 1.816. Outra: a conta não sabe a fama de praia nenhuma, e em 535 dias refeitos com vento medido ela põe Regência no topo do estado e Praia do Morro, Piúma e Camburi entre as mansas. A prova de verdade vem de quem cai: use **Contar como estava o mar**, no site.

## Câmeras

Doze praias têm câmera. As do YouTube e da Windy abrem dentro do site; as outras são link pra página do dono. Toda manhã o cálculo confere se cada vídeo do YouTube ainda existe. Se saiu do ar, o site passa a abrir a transmissão atual do canal, e o registro da rodada avisa qual trocar em `dados/praias.json`.

## Ajustar

Tudo que é de cada praia está em `dados/praias.json`:

- `fator`: multiplica o tamanho calculado. Se Castelhanos sempre quebra menor que o previsto, ponha `"fator": 0.8`.
- `mare`: a maré que o pico pede. `centro` vai de 0 (seca) a 1 (cheia).
- `camera`: `{"tipo": "link", "url", "dono"}`, `{"tipo": "youtube", "video", "canal", "url", "dono"}` ou `{"tipo": "windy", "id", "url", "dono"}`.
- `sobre` e `certeza`: os textos do lugar. Sem eles, o site descreve a praia pelo que a conta achou.
- `artigo`: `"a"`, `"o"` ou vazio, para escrever "na Riviera", "no Tombo", "em Ubu".

As curvas da nota ficam em `surfcast/nota.py`.

### Incluir uma praia

1. Acrescente a entrada em `dados/praias.json`: `centro` é um ponto na areia, `trecho_m` o comprimento da praia, `mare_de` uma das marés listadas ali. A orientação e o ponto do modelo saem da costa.
2. Refaça as tabelas:

```bash
pip install -r ferramentas/requirements.txt
```

```bash
python3 ferramentas/alcance.py && python3 ferramentas/grade_ondas.py && python3 ferramentas/mapa.py && python3 ferramentas/clima.py
```

Para uma praia fora do ES e da Baixada, acrescente antes a costa em `dados/litoral.json` (terra à esquerda da linha, como no OpenStreetMap) e o fundo com `ferramentas/fundo.py`. Para outro porto de maré, baixe a tábua em PDF da Marinha e rode `ferramentas/ajusta_mare.py`.

### Se faltar uma fonte

O MFWAM fornece os trens de onda. Se faltar um dos três modelos na célula do Mix ES, a conta tenta outra célula aprovada e, sem trio, mantém a previsão original da hora. Também buscamos GFS Wave da NOAA e GWAM do DWD pelo [Open-Meteo Marine](https://open-meteo.com/en/docs/marine-weather-api) pra comparar. Onde faltar o MFWAM, tentamos primeiro GFS e depois GWAM, sem misturar a reserva. As duas grades têm 0,25°, com menos detalhe perto da costa. A tabela `dados/grade_reserva.json` traz as profundidades e as opções de cada ponto. A cada rodada voltamos a testar a fonte principal.

Se o serviço inteiro cair ou sobrarem pontos sem cobertura, o gerador busca o [GFS Wave direto da NOAA](https://www.nco.ncep.noaa.gov/pmb/products/wave/). É uma rota independente pro mesmo modelo americano. São seis recortes por dia de previsão, de três em três horas, com interpolação entre eles. Os 42 recortes servem pras ondas, pro vento e pro mapa. A [pausa do NOMADS](https://nomads.ncep.noaa.gov/info.php?page=gribfilter) de dez segundos entre consultas acrescenta pelo menos sete minutos à rodada de emergência. Só a falta do desenho em mar aberto não dispara esse download.

A previsão informa a fonte e identifica cada praia em reserva. A confiança fica no máximo em média nas regiões afetadas. Essas reservas ainda não foram aferidas com a boia. Se faltar cobertura mesmo assim, o site sinaliza o uso da última busca válida, aceita por menos de quatro dias e sujeita à conferência da previsão. O histórico diário registra as fontes pra comparar depois.

## Publicar

As rodadas estão agendadas pras 4h13, 10h13 e 16h13 de Brasília no ramo principal. O GitHub pode atrasar o início. O arquivo `.github/workflows/previsao.yml` gera os dados e os grava no repositório. A Cloudflare publica o site a partir do ramo. Pra rodar fora de hora, abra [Previsão diária](https://github.com/diego-gallina/surfcast/actions/workflows/previsao.yml) e escolha **Run workflow**.

### surf.dgo.fi, no Cloudflare

O login e os relatos precisam de servidor, e o GitHub Pages não tem. No Cloudflare vai tudo junto e cabe no plano gratuito. É uma vez só:

1. No painel do Cloudflare: **Workers & Pages > Create application > GitHub**, escolha `diego-gallina/surfcast`, deixe o nome **surfcast** e toque em **Save and Deploy**.
2. Pronto. `wrangler.jsonc` já pede o endereço `surf.dgo.fi`, e o Cloudflare cria o DNS e o certificado. Dali em diante, cada atualização do repositório publica sozinha, inclusive a previsão de todo dia.

### Login com o Google

1. No [Google Cloud](https://console.cloud.google.com/auth/clients): **Create client > Web application**. Em **Authorized JavaScript origins**, ponha `https://surf.dgo.fi`.
2. Em **Audience**, toque em **Publish app**, senão só conta de teste entra.
3. Copie o **Client ID** (não é segredo) pra `GOOGLE_CLIENT_ID`, em [`wrangler.jsonc`](https://github.com/diego-gallina/surfcast/edit/dgo/loving-tesla-pv53fm/wrangler.jsonc).
4. Configure `ADMIN_EMAIL_SHA256` com o SHA-256 do e-mail de moderação em minúsculas. O Worker só dá a função a quem comprovar esse e-mail pelo Google.

Sem o Client ID, o site funciona igual, só sem o botão Entrar.

## Testes

```bash
python3 -m pytest -q testes
```

```bash
node --test testes/*.test.mjs
```

Pra testar o servidor no seu computador (precisa do Node 22):

```bash
npm install && npx wrangler dev
```

## Limites

- As provas valem para as primeiras horas da previsão. Dali em diante o erro cresce, e a linha "Confiança" do site mostra isso.
- O mapa de fundo tem células de 450 m. Laje e banco de areia não aparecem.
- Praia abrigada erra mais que praia aberta. Meaípe, Praia do Morro, Camburi, Pernambuco e Santos são as mais incertas.
- Na Baixada Santista nada foi conferido com boia, e a régua da nota é a do ES. Trate como estimativa.
- "Setiba" aqui é o **Setibão**: a enseada central de Setiba é cercada de pedras e quase não tem onda.
- O Open-Meteo gratuito é só pra uso não comercial. Com anúncio ou assinatura, precisa do plano pago. A [FAQ da EOX](https://cloudless.eox.at/documentation/faq) permite uso comercial da camada de 2016 com crédito e tráfego razoável. Confirme o endpoint antes de monetizar, pois o portal antigo tem termos diferentes.
- Não use pra navegar.

## Créditos

Dados: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), [MET Norway](https://api.met.no/) (CC BY 4.0), [SiMCosta](https://simcosta.furg.br/), [Marinha do Brasil](https://www.marinha.mil.br/chm/tabuas-de-mare), [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL), [GEBCO 2020](https://www.gebco.net/) e Natural Earth. Mapa: [MapLibre](https://maplibre.org/) (BSD), blocos do [OpenFreeMap](https://openfreemap.org/) e satélite [EOxCloudless 2016](https://cloudless.eox.at) (CC BY 4.0). Fontes: Caprasimo e Figtree (OFL).

O código é próprio. Serviram de inspiração o mapa de ondas da [Windy](https://www.windy.com/), [Fish Forecast](https://github.com/TutubanaS/surf-calendar-plugin), [Refract](https://github.com/igorjba/refract) e [OlhaOnda](https://github.com/JayGovinda13/olhaonda).

### Login e avisos

A entrada é só pelo Google. No Brave, se a inscrição falhar, confira a permissão do site e procure “push” nas configurações de privacidade. Após ativar as mensagens push do Google, reinicie o navegador e tente de novo.

Em Avisos do mar, o teste sai em 30 segundos. Feche o site e confira a central de notificações. O agendamento normal dispara às 18h de Brasília pra previsão de amanhã.

Se o navegador recusar a inscrição, dá pra escolher avisos só com o site aberto. Uma aba suspensa pode atrasar o aviso até a volta, antes da meia-noite. O teste de tela não confirma entrega em segundo plano. Sair da conta desliga o modo local. Pra desligar uma inscrição completa, use **Desligar** antes de sair.

### Meu surfe, diário e conferência

Tamanho, nível, prancha e área ficam no aparelho. O nível filtra altura e, pra quem começa, vento. A prancha desempata opções com até meio ponto de diferença. A nota pública permanece a mesma. Os filtros são preferências, sem garantia de condições seguras.

Ao ver de novo o mesmo pico e dia em outra rodada, o navegador aponta até duas mudanças relevantes na melhor janela. Os limiares são um ponto na nota, duas horas no pico, 30 cm na série ou 8 km/h no vento.

O diário resume cada mês, incluindo sessões privadas só pra quem registrou. A comparação pública usa a previsão guardada na véspera e a faixa de tamanho observada na mesma praia, data e hora. Conta um relato público por pessoa, pico e dia nos últimos 90 dias, sem os ocultos pela moderação. Com 10 relatos, aparece o balanço e a quantidade de dias observados. Isso mede concordância de faixas, não erro em centímetros.
