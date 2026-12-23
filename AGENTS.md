# Guia pra continuar o Dá Pra Cair

Escrito em 23/12/2026 pra qualquer pessoa ou IA pegar daqui sem a conversa que deu origem ao site.

## O que falta, em ordem

1. **Ligar o Cloudflare** (só quem tem a conta consegue): passos em [README, Publicar](README.md#publicar). Até lá o site vive no GitHub Pages, sem login nem relatos.
2. **Criar o Client ID do Google** e pôr em `GOOGLE_CLIENT_ID`, no `wrangler.jsonc`. O código do login está pronto e testado com chaves de mentira; falta testar com o Google de verdade.
3. **Com `surf.dgo.fi` no ar:** trocar `diego-gallina.github.io/surfcast` por `surf.dgo.fi` em `site/index.html` (imagem de compartilhar) e no README.
4. **Conferir em produção:** entrar, contar um relato, dar valeu, apagar. A primeira conta a entrar vira a que administra o site.

Ideias pra depois, nenhuma começada: foto no relato (R2), aviso quando a praia guardada passa de 6, litoral norte de SP, usar os relatos pra ajustar o `fator` de cada praia.

## O jeito do projeto

- Texto informal e curto, com "pra" no lugar de "para". Há teste pra isso em `testes/test_texto_sol.py`.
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
