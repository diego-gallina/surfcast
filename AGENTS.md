# Guia pra continuar o Dá Pra Cair

Escrito em 23/12/2026 pra qualquer pessoa ou IA pegar daqui sem a conversa que deu origem ao site.

## O que falta, em ordem

### 1. Mapa: encher o mar inteiro (começado, falta o desenho)

De longe, a onda para a uns 60 km da costa e o resto do mar fica chapado, com borda aparecendo. A meta é o mar todo vivo, sem emenda, com setas que concordam entre si.

**Os dados já saem todo dia, falta usar:**

- `previsao.json > largo`: 68 pontos do modelo. `horas` (5 por dia), `onde` [lat, lon], e por horário (5 × 7 dias) as listas `h` (altura em dm), `tp` (s) e `dir` (graus de onde a onda **vem**). Pode vir `null`: aí o mapa fica como está hoje.
- `site/dados/mapa/largo.json`: grade de 9 km em volta de `origem`. Profundidade em metros = (byte de `z` / 255)² × `fundura`. `mascara` / 255 = quanto desenhar ali (0 em terra e perto das costas que o site não detalha).

**O que fazer em `site/mapa.js`, na classe `Ondas`:**

1. Criar uma folha larga, desenhada antes das regiões. Espalhar as direções dos pontos pela grade com peso por distância. A fase da onda é a superfície cuja inclinação mais se parece com essas direções (mínimos quadrados: equação de Poisson com borda livre, sobre-relaxação, umas 160 voltas partindo de um plano). As cristas são as curvas de nível dela, no mesmo shader.
2. Pintar a água pela profundidade: `--mar-fundo` até uns 40 m e, dali pra baixo, um tom mais fundo novo (`--mar-abismo`, um pra cada modo). Aparecem a plataforma, Abrolhos e os montes submarinos.
3. Abaixo do zoom 8, só a folha larga mostra crista e seta. De 8 a 8,8, as das regiões entram e a larga sai debaixo delas. Hoje setas vizinhas discordam porque cada região mostra a ondulação que manda na praia dela.
4. Seta aparece inteira ou não aparece: decidir pela posição do centro dela, não pixel a pixel.
5. Nome de cidade não pode ficar embaixo de pino: `text-variable-anchor` pro lado da terra, ou uma camada de símbolos invisível que reserve o lugar.
6. Limitar `pixelRatio` do mapa a 2, pra não pesar no celular.

### 2. Colocar no ar em surf.dgo.fi

1. **Ligar o Cloudflare** (só quem tem a conta consegue): passos em [README, Publicar](README.md#publicar). Até lá o site vive no GitHub Pages, sem login nem relatos.
2. **Criar o Client ID do Google** e pôr em `GOOGLE_CLIENT_ID`, no `wrangler.jsonc`. O código do login está pronto e testado com chaves de mentira. Falta testar com o Google de verdade.
3. Com o endereço no ar, trocar `diego-gallina.github.io/surfcast` por `surf.dgo.fi` em `site/index.html` (imagem de compartilhar) e no README.
4. Conferir em produção: entrar, contar um relato, dar valeu, apagar. A primeira conta a entrar vira a que administra o site.

### 3. Ideias, nenhuma começada

Foto no relato (R2), aviso quando a praia guardada passa de 6, litoral norte de SP, usar os relatos pra ajustar o `fator` de cada praia, medir visitas com o Cloudflare Web Analytics.

## O jeito do projeto

- Texto falado, curto e rápido: "pra" no lugar de "para", "tá" no lugar de "está", sem ponto e vírgula. Há teste pra isso em `testes/test_texto_sol.py`.
- As fontes Caprasimo e Figtree ficam: são a cara do site.
- Cores claras e naturais (areia, água, sol). O site abre sempre claro; o escuro é escolha. Rosa com azul-cobalto já foi tentado e não agradou.
- Repositório dos outros serve de inspiração, nunca de cópia. Biblioteca com licença, como o MapLibre, pode.

## Licenças pra lembrar se um dia houver anúncio ou plano pago

- **Open-Meteo** (ondas e vento): o plano grátis proíbe uso comercial, e anúncio já conta. Precisa do plano pago.
- **EOX** (satélite): a imagem de 2016 é CC BY 4.0, mas o servidor de imagens grátis é pra uso não comercial.
- **Câmeras:** são dos outros. As do YouTube e da Windy usam o player oficial. OndasOnline, Gurinet, Câmeras do Mundo e Santos Surf Photo são só link: não copiar imagem delas sem pedir.

## Mapa do código

| Onde | O quê |
|---|---|
| `surfcast/` | Calcula a previsão. Só Python padrão. `python3 -m surfcast` grava `site/dados/previsao.json` |
| `ferramentas/` | Refaz as tabelas de cada praia (costa, fundo, raios, clima, maré). Roda à mão, só quando muda praia |
| `dados/praias.json` | A lista de praias, regiões, marés e câmeras. É onde se mexe pra incluir praia |
| `dados/largo.json` | Pontos do modelo em mar aberto, escolhidos por `ferramentas/largo.py` |
| `site/app.js` | A página: estado, textos, tabelas, gráfico, bússola |
| `site/mapa.js` | O mapa: estilo, camada das ondas e das setas, pinos |
| `site/mar.js` | A conta de como a crista viaja no raso, usada no mapa e no desenho de perto |
| `site/conta.js` | Login, praias guardadas e relatos, no navegador |
| `nuvem/` | O servidor no Cloudflare: `api.js` (rotas e conferências), `google.js` (comprovante do Google), `livro.js` (banco) |
| `site/_headers` | Regras de segurança do navegador. Serviço externo novo precisa entrar aqui, senão é bloqueado no Cloudflare |

O pacote Python, o repositório e o projeto no Cloudflare ainda se chamam `surfcast`, o nome antigo. No site só aparece Dá Pra Cair. O nome no `wrangler.jsonc` precisa ser igual ao do projeto no painel.

## Regras que evitam quebrar

- O ramo principal é `dgo/loving-tesla-pv53fm`. Um robô grava a previsão nele todo dia: puxe antes de enviar.
- `site/dados/previsao.json`, `dados/ultimo/` e `dados/historico/` são gerados. Não edite à mão.
- Tudo que vem de dado ou de gente entra na página como texto (`el` em `pecas.js`), nunca como HTML.
- `gerar.confere` barra previsão quebrada. Se ela reclamar, conserte a causa em vez de afrouxar a barreira.
- Mexeu em `dados/praias.json`? Rode `alcance.py`, `mapa.py` e `clima.py`, nessa ordem.

## Conferir antes de enviar

```bash
python3 -m pytest -q testes
```

```bash
node --test testes/*.test.mjs
```

```bash
npx wrangler deploy --dry-run
```

## O que se sabe da precisão

Contra a boia ES-1: 11 cm de erro médio na onda em mar aberto e 4,8 km/h no vento. Maré: 3 minutos no ES e 12 em Santos. O tamanho na areia nunca foi medido, e na Baixada nada foi conferido com boia. O teste mais fraco hoje é esse, e os relatos existem pra resolver.
