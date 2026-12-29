import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as espera } from 'node:timers/promises';
import { primeiraPrevisao, intervalo } from '../site/app.js';

const hoje = '2026-12-29', agora = Date.parse(hoje + 'T07:00-03:00');
const resposta = (...datas) => ({ ok: true, json: async () => ({ dias: datas.map(data => ({ data })) }) });

function aba(t, busca) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: agora });
  const janela = new EventTarget(), doc = new EventTarget(), main = {}, campos = {};
  doc.querySelector = () => main;
  doc.createElement = () => ({ setAttribute() {}, append() {} });
  doc.getElementById = id => campos[id] ??= { contains: () => false, replaceChildren() {} };
  const globais = { document: doc, addEventListener: janela.addEventListener.bind(janela),
    removeEventListener: janela.removeEventListener.bind(janela) };
  for (const [nome, valor] of Object.entries(globais)) {
    const anterior = Object.getOwnPropertyDescriptor(globalThis, nome);
    t.after(() => anterior ? Object.defineProperty(globalThis, nome, anterior) : delete globalThis[nome]);
    globalThis[nome] = valor;
  }
  const buscaFalsa = t.mock.method(globalThis, 'fetch', busca);
  return { janela, doc, main, chamadas: () => buscaFalsa.mock.callCount() };
}

test('encurta a espera só quando a rodada completa 24 horas', t => {
  t.mock.timers.enable({ apis: ['Date'], now: agora });
  const anterior = '2026-12-28T07:00:01-03:00';
  assert.equal(intervalo(anterior, 15), 900000);
  assert.equal(intervalo(anterior, 5), 300000);
  t.mock.timers.tick(1000);
  assert.equal(intervalo(anterior, 15), 60000);
  assert.equal(intervalo(anterior, 5), 60000);
});

test('aborta a leitura travada em 20 s e recupera ao voltar a conexão', { timeout: 3000 }, async t => {
  let sinal;
  const { janela, chamadas } = aba(t, async (url, opcoes) => {
    if (sinal) return resposta('2026-12-28', hoje);
    sinal = opcoes.signal;
    return { ok: true, json: () => new Promise((_, rejeita) => sinal.addEventListener('abort', rejeita)) };
  });
  const carregando = primeiraPrevisao();
  await espera();
  t.mock.timers.tick(19999);
  assert.equal(sinal.aborted, false);
  t.mock.timers.tick(1);
  assert.equal(sinal.aborted, true);
  await espera();
  janela.dispatchEvent(new Event('online'));
  assert.equal((await carregando).selecao.hoje, 1);
  t.mock.timers.tick(120000);
  await espera();
  assert.equal(chamadas(), 2);
});

test('sem hoje, tenta de novo em dois minutos e espera a aba ficar visível', { timeout: 3000 }, async t => {
  let data = '2026-12-27';
  const { doc, main, chamadas } = aba(t, async () => resposta(data));
  const carregando = primeiraPrevisao();
  await espera();
  assert.equal(main.hidden, true);
  t.mock.timers.tick(120000);
  await espera();
  assert.equal(chamadas(), 2);
  doc.hidden = true;
  data = hoje;
  t.mock.timers.tick(120000);
  await espera();
  assert.equal(chamadas(), 2);
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal((await carregando).selecao.hoje, 0);
  assert.equal(chamadas(), 3);
});
