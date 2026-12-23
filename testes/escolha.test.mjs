import test from 'node:test';
import assert from 'node:assert/strict';
import { consulta, datas, mudanca, sugira } from '../site/escolha.js';

const dias = [{data:'2026-12-23'}, {data:'2026-12-24'}];
const praia = (id, regiao, hb, nota, kmh) => ({id, regiao, dias:[{},{}], hb, nota, kmh});
const grupos = ['norte','sul','santos'].map(id => ({
  id, uf:id === 'santos' ? 'SP' : 'ES', dias:dias.map(() => ({nasce:'05:36', poe:'18:00'}))
}));
const P = {primeira:5, ultima:8, hoje:0, regioes:grupos, praias:[
  praia('a', 'norte',[.7,.5,1.2,1.7],[10,7,7.5,7.5],[8,6,2,4]),
  praia('b', 'sul',[.7,.8,.9,.9],[9,8,8,6],[4,17,7,6]),
  praia('c', 'santos',[1,1,1,1],[10,10,10,10],[3,2,3,1])
]};
const busca = (perfil, h = 5, guardadas = []) => sugira(P, 0, grupos[0], perfil, guardadas, h);

test('respeita o nível, a luz, o vento e a hora de quem abre', () => {
  const r = busca({nivel:'inicio'});
  assert.equal(r.p.id, 'b');
  assert.equal(r.h, 7);
  assert.equal(r.nota, 8);
  assert.equal(busca({nivel:'inicio'}, 8).h, 8);
  assert.ok(busca({nivel:'inicio'}, 9).aviso);
  assert.ok(busca({nivel:'meio', tipo:'grande'}).aviso);
  assert.equal(busca({nivel:'avancado', tipo:'grande'}).p.id,'a');
});

test('prancha desempata sem mexer na nota e guardadas respeitam a área', () => {
  const r = busca({onde:'regiao', prancha:'long'});
  assert.equal(r.p.id, 'a');
  assert.equal(r.h, 6);
  assert.equal(r.nota, 7);
  assert.equal(busca({onde:'regiao', prancha:'curta'}).h, 7);
  assert.equal(busca({onde:'regiao', prancha:'todas'}).h, 7);
  assert.equal(busca({onde:'minhas'}, 5, ['a','c']).p.id, 'a');
  assert.ok(busca({onde:'minhas'}, 5, ['c']).aviso);
  assert.ok(busca({onde:'minhas'}).aviso);
});

test('nunca sugere hora sem previsão, nem depois do pôr do sol', () => {
  const q = structuredClone(P);
  q.regioes[0].dias[0].poe = '08:10';
  q.praias[0].kmh[1] = null;
  q.praias[0].nota[2] = null;
  assert.ok(sugira(q,0,grupos[0],{onde:'regiao'},[],5).aviso);
  assert.ok(sugira(q,1,grupos[0],{},[],10).aviso);
});

test('avisa só ao consultar outra rodada pra mesma praia e data', () => {
  const base = {pico:6, hb:.8, nota:6, kmh:10};
  const a = consulta('a', dias[0].data, '2026-12-22T18:00:00Z', base);
  const b = consulta('a', dias[0].data, '2026-12-23T07:00:00Z', {...base,pico:8,nota:5});
  for (const vazio of [null, a, {...a,praia:'b'}, {...a,data:'2026-12-24'}]) {
    assert.equal(mudanca(vazio, {...b,gerado:a.gerado}), '');
  }
  assert.equal(mudanca({...a,praia:'b'}, b), '');
  assert.equal(mudanca({...a,data:'2026-12-24'}, b), '');
  assert.equal(mudanca(b,a), '');
  assert.match(mudanca(a,b), /nota de 6,0 pra 5,0 · melhor hora de 6h pra 8h/);
  assert.equal(mudanca(a,{...b, pico:7, nota:5.1, hb:1.09, vento:17}), '');
  assert.match(mudanca(a,{...b,pico:6,nota:6,hb:1.1,vento:18}), /série de 0,8 pra 1,1 m · vento de 10 pra 18/);
  assert.equal(consulta('a',dias[0].data,a.gerado,{...base,hb:null}), null);
});

test('a virada de dia não volta pra ontem nem perde o dia futuro consultado', () => {
  assert.deepEqual(datas(dias,'2026-12-23','2026-12-24'), {hoje:0,dia:1});
  assert.deepEqual(datas(dias,'2026-12-24','2026-12-23'), {hoje:1,dia:1});
  assert.deepEqual(datas(dias.slice(1),'2026-12-24','2026-12-24'), {hoje:0,dia:0});
  assert.equal(datas(dias,'2026-12-25'), null);
});
