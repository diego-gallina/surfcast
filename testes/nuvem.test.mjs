import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { balanco, retrospectiva } from '../site/diario.js';
import { atende } from '../nuvem/api.js';
import { confereGoogle } from '../nuvem/google.js';
import { Livro, POR_DIA } from '../nuvem/livro.js';
import { Mare, rodada } from '../nuvem/mare.js';

const CLIENTE = 'teste.apps.googleusercontent.com', CASA = 'https://surf.dgo.fi', AGORA = Date.parse('2026-12-23T18:00:00Z');
const b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const par = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const doGoogle = await par(), falso = await par();
const chaves = { keys: [{ ...(await crypto.subtle.exportKey('jwk', doGoogle.publicKey)), kid: 'k1' }] };
const busca = async () => new Response(JSON.stringify(chaves));
async function comprovante(dados = {}, { par: p = doGoogle, cabeca = { alg: 'RS256', kid: 'k1' } } = {}) {
  const s = AGORA / 1000, t = `${b64(cabeca)}.${b64({ iss: 'https://accounts.google.com', aud: CLIENTE, sub: '1', given_name: 'Diego', iat: s, exp: s + 3600, ...dados })}`;
  return `${t}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', p.privateKey, new TextEncoder().encode(t))).toString('base64url')}`;
}

function site(admin) {
  const db = new DatabaseSync(':memory:'), livro = new Livro({ exec(q, ...v) { const l = db.prepare(q).all(...v); return { toArray: () => l }; } });
  const pede = async (metodo, rota, { corpo, biscoito, origem = CASA, agora = AGORA } = {}) => {
    const r = await atende(new Request(`${CASA}/api/${rota}`, { method: metodo, body: corpo && JSON.stringify(corpo), headers: { ...(metodo === 'GET' ? {} : { Origin: origem }), ...(biscoito ? { Cookie: `outro=1; ${biscoito}` } : {}) } }), { livro, praias: new Set(['ule', 'ubu', 'tombo']), cliente: CLIENTE, admin, agora, google: { busca } });
    return { codigo: r.status, ...(await r.json()), novo: r.headers.get('Set-Cookie') };
  };
  const entra = async (sub, nome, favoritas) => { const r = await pede('POST', 'entrar', { corpo: { credencial: await comprovante({ sub, given_name: nome }), favoritas } }); assert.equal(r.codigo, 200); return r.novo.split(';')[0]; };
  return { pede, entra, db, livro };
}

test('nome invisível do X ganha apelido sem sobrescrever nome escolhido', () => {
  const { livro, db } = site();
  const pessoa = { sub: 'x:42', nome: '\u05b4', favoritas: [], dono: false };
  assert.equal(livro.entra(pessoa, 'a', AGORA).nome, 'Surfista');
  db.prepare('UPDATE pessoas SET nome = ? WHERE id = ?').run('\u05b4', pessoa.sub);
  assert.equal(livro.entra(pessoa, 'b', AGORA).nome, 'Surfista');
  livro.nomeia(pessoa.sub, 'Maré');
  assert.equal(livro.entra(pessoa, 'c', AGORA).nome, 'Maré');
  db.close();
});

const RELATO = { praia: 'ule', data: '2026-12-23', hora: 7, tamanho: 'Cintura', agua: 'Boa', nota: 6.5, texto: 'Terral a manhã toda', previsto: { nota: 5.8, hb: .9, tp: 9, dir: 160, kmh: 12, vdir: 300 } };

test('só passa comprovante assinado pelo Google, pra este site e no prazo', async () => {
  const c = async (d, o) => confereGoogle(await comprovante(d, o), CLIENTE, { agora: AGORA, busca });
  assert.deepEqual(await c(), { sub: '1', nome: 'Diego' });
  assert.equal(await c({ aud: 'outro-site' }), null);
  assert.equal(await c({ iss: 'https://golpe.com' }), null);
  assert.equal(await c({ exp: AGORA / 1000 - 120 }), null);
  assert.equal(await c({}, { par: falso }), null);
  assert.equal(await c({}, { cabeca: { alg: 'none', kid: 'k1' } }), null);
  assert.equal(await c({}, { cabeca: { alg: 'RS256', kid: 'desconhecida' } }), null);
  for (const lixo of ['', 'a.b', 'a.b.c', null, 'x'.repeat(6000)]) assert.equal(await confereGoogle(lixo, CLIENTE, { agora: AGORA, busca }), null);
  const t = (await comprovante()).split('.'); t[1] = b64({ iss: 'https://accounts.google.com', aud: CLIENTE, sub: '999', exp: AGORA / 1000 + 99, iat: AGORA / 1000 });
  assert.equal(await confereGoogle(t.join('.'), CLIENTE, { agora: AGORA, busca }), null); // dados trocados depois de assinar
});

test('entra, continua dentro, troca o nome e sai', async () => {
  const s = site(), r = await s.pede('POST', 'entrar', { corpo: { credencial: await comprovante(), favoritas: ['ule', 'nao-existe', 'ule'] } });
  assert.match(r.novo, /^__Host-cair=[0-9a-f]{64}; Path=\/; Max-Age=7776000; Secure; HttpOnly; SameSite=Lax$/);
  assert.deepEqual(r.eu, { nome: 'Diego', dono: true, favoritas: ['ule'], relatos: 0 });
  const b = r.novo.split(';')[0];
  assert.equal((await s.pede('GET', 'eu', { biscoito: b })).eu.nome, 'Diego');
  assert.equal((await s.pede('PUT', 'eu', { biscoito: b, corpo: { nome: '  Dgo\u0000 \u202e ' } })).eu.nome, 'Dgo');
  assert.equal((await s.pede('PUT', 'eu', { biscoito: b, corpo: { nome: 'x' } })).codigo, 400);
  assert.equal((await s.pede('GET', 'eu', { biscoito: b, agora: AGORA + 91 * 864e5 })).eu, null); // venceu
  assert.ok(!JSON.stringify(s.db.prepare('SELECT * FROM entradas').all()).includes(b.split('=')[1])); // a chave não fica guardada
  await s.pede('POST', 'sair', { biscoito: b });
  assert.equal((await s.pede('GET', 'eu', { biscoito: b })).eu, null);
});

test('entrada recusada e pedido de outro site não passam', async () => {
  const s = site(), b = await s.entra('1', 'Diego');
  assert.equal((await s.pede('POST', 'entrar', { corpo: { credencial: await comprovante({}, { par: falso }) } })).codigo, 401);
  assert.equal((await s.pede('POST', 'relatos', { biscoito: b, corpo: RELATO, origem: 'https://golpe.com' })).codigo, 403);
  assert.equal((await s.pede('POST', 'relatos', { corpo: RELATO })).codigo, 401);
  assert.equal((await s.pede('GET', 'segredo')).codigo, 404);
});

test('praias guardadas acompanham a conta', async () => {
  const s = site(), b = await s.entra('1', 'Diego', ['ubu']);
  await s.pede('PUT', 'favoritas', { biscoito: b, corpo: { favoritas: ['tombo', 'ule', 'inventada'] } });
  assert.deepEqual((await s.pede('GET', 'eu', { biscoito: await s.entra('1', 'Diego', []) })).eu.favoritas, ['tombo', 'ule']); // outro aparelho
});

test('relato: aparece pra todos, sem identificar a conta, e recusa bobagem', async () => {
  const s = site(), b = await s.entra('1', 'Diego');
  assert.equal((await s.pede('POST', 'relatos', { biscoito: b, corpo: { ...RELATO, texto: ' bom\n\n<b>demais</b> ' + 'x'.repeat(400) } })).codigo, 201);
  const [r] = (await s.pede('GET', 'relatos')).relatos;
  assert.equal(r.texto.length, 280); assert.ok(r.texto.startsWith('bom <b>demais</b> x')); // o site mostra como texto puro
  assert.deepEqual(Object.keys(r).sort(), ['agua', 'data', 'dei', 'hora', 'id', 'meu', 'nome', 'nota', 'praia', 'previsto', 'tamanho', 'texto', 'valeu']);
  assert.equal(r.meu, false); assert.deepEqual(r.previsto, RELATO.previsto);
  for (const ruim of [{ praia: 'marte' }, { data: '2026-12-24' }, { data: '2026-12-01' }, { data: 'ontem' }, { hora: 3 }, { hora: 7.5 }, { tamanho: 'Tsunami' }, { agua: '' }, { nota: 11 }, { nota: '9' }]) assert.equal((await s.pede('POST', 'relatos', { biscoito: b, corpo: { ...RELATO, hora: 9, ...ruim } })).codigo, 400, JSON.stringify(ruim));
  assert.equal((await s.pede('POST', 'relatos', { biscoito: b, corpo: RELATO })).codigo, 409);
  await s.pede('POST', 'relatos', { biscoito: b, corpo: { ...RELATO, hora: 9, previsto: { nota: 'x' } } });
  assert.equal((await s.pede('GET', 'relatos')).relatos[0].previsto, null);
});

test('limite de relatos por dia', async () => {
  const s = site(), b = await s.entra('1', 'Diego'), codigos = [];
  for (let k = 0; k < POR_DIA + 1; k++) codigos.push((await s.pede('POST', 'relatos', { biscoito: b, corpo: { ...RELATO, data: "2026-12-22", hora: 5 + k } })).codigo);
  assert.deepEqual([codigos.filter(c => c === 201).length, codigos.at(-1)], [POR_DIA, 429]);
  assert.equal((await s.pede('POST', 'relatos', { biscoito: b, corpo: { ...RELATO, praia: 'ubu' }, agora: AGORA + 25 * 36e5 })).codigo, 201);
});

test('valeu liga e desliga; três denúncias escondem até a revisão', async () => {
  const s = site(), dono = await s.entra('1', 'Diego'), autor = await s.entra('2', 'Ana'), outros = [await s.entra('3', 'Bia'), await s.entra('4', 'Caio'), await s.entra('5', 'Davi')];
  await s.pede('POST', 'relatos', { biscoito: autor, corpo: RELATO });
  const id = (await s.pede('GET', 'relatos')).relatos[0].id;
  await s.pede('POST', `relatos/${id}/valeu`, { biscoito: outros[0] }); await s.pede('POST', `relatos/${id}/valeu`, { biscoito: outros[1] });
  assert.deepEqual(await s.pede('GET', 'relatos', { biscoito: outros[0] }).then(r => [r.relatos[0].valeu, r.relatos[0].dei]), [2, true]);
  await s.pede('POST', `relatos/${id}/valeu`, { biscoito: outros[0] });
  assert.equal((await s.pede('GET', 'relatos')).relatos[0].valeu, 1);
  for (const o of [...outros, outros[0]]) await s.pede('POST', `relatos/${id}/denuncia`, { biscoito: o });
  assert.equal((await s.pede('GET', 'relatos')).relatos.length, 0);
  assert.equal((await s.pede('GET', 'relatos', { biscoito: dono })).relatos[0].denuncias, 3);
  assert.equal((await s.pede('DELETE', `relatos/${id}`, { biscoito: outros[0] })).codigo, 403);
  assert.equal((await s.pede('DELETE', `relatos/${id}`, { biscoito: dono })).codigo, 200);
  assert.equal((await s.pede('DELETE', `relatos/${id}`, { biscoito: autor })).codigo, 404);
});

test('apagar a conta leva tudo junto', async () => {
  const s = site(); await s.entra('1', 'Diego'); const b = await s.entra('2', 'Ana');
  await s.pede('POST', 'relatos', { biscoito: b, corpo: RELATO });
  assert.equal((await s.pede('DELETE', 'eu', { biscoito: b })).codigo, 200);
  assert.equal((await s.pede('GET', 'relatos')).relatos.length, 0);
  for (const t of ['pessoas', 'entradas', 'relatos', 'valeus']) assert.ok(!JSON.stringify(s.db.prepare(`SELECT * FROM ${t}`).all()).includes('Ana') && !s.db.prepare(`SELECT * FROM ${t}`).all().some(l => l.pessoa === '2' || l.id === '2'), t);
});

test('no Worker, o primeiro visitante não herda a moderação', async () => {
  const email = 'teste@example.org';
  const s = site(Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(email))).toString('hex'));
  for (const [sub, verificado, dono] of [['1', false, false], ['2', true, true]]) {
    const credencial = await comprovante({ sub, email, email_verified: verificado });
    const r = await s.pede('POST', 'entrar', { corpo: { credencial } });
    assert.equal(r.eu.dono, dono);
    assert.ok(!JSON.stringify(r).includes(email));
  }
});

test('avatar fica na conta e no relato até a pessoa tirar', async () => {
  const s = site(), biscoito = await s.entra('1', 'Diego');
  const salva = avatar => s.pede('PUT', 'eu', { biscoito, corpo: { nome: 'Diego', avatar } });
  assert.equal((await s.pede('PUT', 'eu', { corpo: { nome: 'Diego', avatar: 'mar-0' } })).codigo, 401);
  for (const lixo of ['mar-10', 'https://exemplo.org/foto', 'data:image/jpeg;base64,AAAA', {}])
    assert.equal((await salva(lixo)).codigo, 400);
  assert.equal((await salva('data:image/jpeg;base64,' + 'A'.repeat(32772))).codigo, 413);
  assert.equal((await salva('mar-9')).eu.avatar, 'mar-9');
  assert.equal((await salva()).eu.avatar, 'mar-9');
  await s.pede('POST', 'relatos', { biscoito, corpo: RELATO });
  assert.equal((await s.pede('GET', 'relatos')).relatos[0].avatar, 'mar-9');
  assert.equal((await salva(null)).eu.avatar, undefined);
  assert.equal((await s.pede('GET', 'relatos')).relatos[0].avatar, undefined);
});

test('sessão privada aparece só no diário, sem valeu ou acesso de outra conta',async()=>{
  const s=site(), outro=await s.entra('1','Dono'), biscoito=await s.entra('2','Ana');
  assert.equal((await s.pede('POST','relatos',{biscoito,corpo:{...RELATO,hora:18}})).codigo,400);
  assert.equal((await s.pede('POST','relatos',{biscoito,corpo:{...RELATO,privado:true}})).codigo,201);
  const {sessoes}=await s.pede('GET','diario',{biscoito});
  assert.equal(sessoes[0].texto,RELATO.texto);
  assert.equal((await s.pede('GET','diario')).codigo,401);
  assert.deepEqual((await s.pede('GET','diario',{biscoito:outro})).sessoes,[]);
  assert.deepEqual((await s.pede('GET','relatos',{biscoito:outro})).relatos,[]);
  assert.equal((await s.pede('POST','relatos/'+sessoes[0].id+'/valeu',{biscoito:outro})).codigo,404);
  assert.equal((await s.pede('DELETE','relatos/'+sessoes[0].id,{biscoito:outro})).codigo,403);
  assert.equal((await s.pede('DELETE','relatos/'+sessoes[0].id,{biscoito})).codigo,200);
  assert.deepEqual((await s.pede('GET','diario',{biscoito})).sessoes,[]);
  assert.equal((await s.pede('GET','avisos')).codigo,401);
  assert.equal((await s.pede('POST','avisos',{biscoito,corpo:{acao:'salvar',destino:'lixo'}})).codigo,400);
});

for (const k of ['facebook','x']) test('Login '+k+' desativado inclusive com credenciais antigas',async()=>{
  const redes={[k]:{id:'cliente',segredo:'secreto'}};
  const url=CASA+'/api/login/'+k;
  for (const method of ['GET','POST']) {
    const r=await atende(new Request(url,{method,headers:{Origin:CASA}}),{redes,livro:{},agora:AGORA});
    assert.equal(r.status,404);
    assert.equal(r.headers.has('Set-Cookie'),false);
  }
  const eu=await atende(new Request(CASA+'/api/eu'),{redes,livro:{},cliente:CLIENTE});
  assert.deepEqual(await eu.json(),{google:CLIENTE,eu:null});
});

test('diário mensal inclui todo o mês só da conta e conta cada dia uma vez', async () => {
  const { entra, pede, livro, db } = site();
  const biscoito = await entra('1', 'Tati'), outro = await entra('2', 'Beto');
  for (let dia = 1; dia <= 11; dia++) {
    const data = '2026-11-'+String(dia).padStart(2,'0');
    for (let hora = 5; hora < 15; hora++) {
      livro.conta('1', { ...RELATO, data, hora, praia: hora === 7 ? 'ubu' : 'ule', privado: hora === 14, agua: hora === 8 ? 'Lisinha' : 'Boa' }, Date.parse(data));
    }
  }
  livro.conta('1', { ...RELATO, privado:true }, AGORA);
  livro.conta('2', { ...RELATO, data:'2026-10-01' }, AGORA);
  const { meses, sessoes } = await pede('GET','diario?mes=2026-11',{ biscoito });
  assert.deepEqual(meses,['2026-12','2026-11']);
  assert.equal(sessoes.length,110);
  assert.equal(sessoes[0].privado,1);
  assert.equal(sessoes[0].data,'2026-11-11');
  assert.deepEqual(retrospectiva(sessoes), {
    titulo:'11 dias no mar · 110 sessões · 2 picos', picos:['ule','ubu'],
    lembranca:'Caiu antes das 8h em 11 dias. Água lisinha em 11 sessões.'
  });
  assert.equal(retrospectiva([sessoes[0]]).titulo,'1 dia no mar · 1 sessão · 1 pico');
  assert.equal(retrospectiva([]),null);
  const dele = await pede('GET','diario?mes=2026-11',{biscoito:outro});
  assert.deepEqual(dele.sessoes,[]);
  assert.deepEqual(dele.meses,['2026-10']);
  assert.equal((await pede('GET','diario?mes=2026-13',{biscoito})).codigo,400);
  assert.equal((await pede('GET','diario?mes=2026-11')).codigo,401);
  db.close();
});

test('balanço usa só a véspera, um relato público por pessoa e dia, em 90 dias de Brasília', async () => {
  const { pede, livro, db } = site();
  const agora = Date.parse('2026-12-24T02:30:00Z'); // ainda é dia 23 em Brasília
  const dia = n => new Date(AGORA - n*864e5).toISOString().slice(0,10);
  const registra = (autor, dias, hora, hb, opcoes = {}) => {
    const data = dia(dias);
    if (hb != null) livro.sql.exec('INSERT OR IGNORE INTO vespera VALUES (?,?,?,?)',data,'ule',hora,hb);
    livro.conta(autor, { ...RELATO, data, hora, ...opcoes }, agora);
  };
  registra('1',0,6,0.5); // substituído pelo relato seguinte
  registra('1',0,7,0.75);
  registra('1',0,8,0.4,{privado:true});
  registra('2',0,9,0.74);
  registra('2',89,7,1.1);
  registra('3',90,7,0.9); // fora da janela
  registra('3',-1,7,0.9); // amanhã em Brasília
  registra('4',0,10,null); // sem véspera
  registra('4',0,11,0.9);
  const alvo = livro.um('SELECT MAX(id) AS id FROM relatos').id;
  for (const id of ['a','b','c']) livro.marca('denuncias',{id},alvo);
  const medidas = (await pede('GET','acerto',{agora})).ule;
  assert.deepEqual(medidas,{n:3,dias:2,iguais:1,acima:1,abaixo:1});
  assert.match(balanco('Ulé',medidas),/3\/10 relatos/);
  assert.doesNotMatch(balanco('Ulé',medidas),/bateu/);
  for (let n=0;n<7;n++) registra('outra'+n,0,7,0.75);
  const visto = livro.acerto(agora).ule;
  assert.deepEqual(visto,{n:10,dias:2,iguais:8,acima:1,abaixo:1});
  assert.match(balanco('Ulé',visto),/8 de 10 relatos de 2 dias/);
  livro.apagaPessoa('1');
  assert.equal(livro.acerto(agora).ule.n,9);
  db.close();
});

function previsao(data, alturas = [.75, 1.1, .5, .78, .75]) {
  const agora = Date.parse(data+'T03:00Z') - 6*36e5; // 18h da véspera em Brasília
  const serie = h => Array(14).fill(h);
  const ule = Object.fromEntries(['mfwam','gfs','gwam','media','mediana'].map((m,i) => [m,serie(alturas[i])]));
  ule.mix = serie((4*alturas[0]+alturas[1])/5);
  const p = {gerado_em:new Date(agora-36e5).toISOString(), dias:[{data:'hoje'},{data}],
    praias:[{id:'ule',nome:'Ulé',dias:[],hb:[...serie(.2),...serie(.75)]}],
    comparacao:{data,praias:{ule}}};
  return {agora,p,ule};
}

test('congela a previsão da véspera e nunca completa uma hora com outro cálculo', async t => {
  const {livro,db} = site();
  t.after(()=>db.close());
  const mare = new Mare(livro,{transactionSync:f=>f()});
  const {agora,p,ule} = previsao('2027-01-01');
  ule.gwam[1] = null;
  ule.gfs[2] = NaN;
  ule.media[3] = -1;
  await mare.prepara(rodada(p,agora));
  const horas = () => livro.todos('SELECT hora FROM modelos_vespera ORDER BY hora').map(r=>r.hora);
  assert.deepEqual(horas(),[5,9,10,11,12,13,14,15,16,17,18]);
  assert.equal(livro.um('SELECT hb FROM vespera WHERE hora=5').hb,.75);
  await mare.prepara(rodada(previsao('2027-01-01',[2,2,2,2,2]).p,agora));
  assert.equal(horas().length,11);
  assert.equal(livro.um('SELECT mfwam FROM modelos_vespera WHERE hora=5').mfwam,.75);
  const prox = previsao('2027-04-01');
  await mare.prepara(rodada(prox.p,prox.agora));
  assert.ok(livro.um("SELECT hora FROM modelos_vespera WHERE data='2027-01-01'"));
  const fim = previsao('2027-04-02');
  await mare.prepara(rodada(fim.p,fim.agora));
  assert.equal(livro.um("SELECT hora FROM modelos_vespera WHERE data='2027-01-01'"),undefined);
});

test('não pontua dados do futuro, do cache ou de outro dia, sem mudar os avisos', () => {
  const {agora,p} = previsao('2027-01-01');
  for (const altera of [{gerado_em:new Date(agora+1).toISOString()}, {gerado_em:'2026-12-31T02:59Z'},
      {ondas:{velho:true}}, {vento:{velho:true}}]) {
    const praia = rodada({...p,...altera},agora).praias[0];
    assert.equal(praia.id,'ule');
    assert.deepEqual(praia.ondas,[]);
    assert.equal(praia.modelos,undefined);
  }
  p.comparacao.data = '2027-01-02';
  assert.equal(rodada(p,agora).praias[0].modelos,undefined);
  p.comparacao.data = '2027-01-01';
  p.comparacao.praias.ule.gfs.pop();
  assert.equal(rodada(p,agora).praias[0].modelos,undefined);
});

test('seis candidatos usam só os mesmos relatos elegíveis e o erro pesa cada dia por igual', async t => {
  const {livro,db,pede} = site();
  t.after(()=>db.close());
  const mare = new Mare(livro,{transactionSync:f=>f()});
  const conta = (pessoa,data,hora,opcoes={})=>livro.conta(pessoa,{...RELATO,data,hora,...opcoes},Date.parse(data));
  for (let n=1;n<=10;n++) {
    const data = '2026-12-'+String(n).padStart(2,'0');
    const {p,ule,agora} = previsao(data);
    ule.mediana[4]=null;
    await mare.prepara(rodada(p,agora));
    conta('1',data,7);
  }
  const dia='2026-12-09';
  conta('1',dia,8,{tamanho:'Cabeça',privado:true});
  conta('2',dia,7,{tamanho:'Peito'});
  conta('3',dia,5);
  conta('3',dia,9); // último relato elegível sem todos os candidatos. Não volta às 5h.
  conta('4',dia,7);
  const id = livro.um('SELECT MAX(id) AS id FROM relatos').id;
  for (const autor of ['a','b','c']) livro.marca('denuncias',{id:autor},id);
  const antes = await pede('GET','acerto',{agora:Date.parse('2026-12-10T02:59Z')});
  assert.deepEqual(antes.ule.modelos,{n:10,dias:9});
  const depois = await pede('GET','acerto');
  assert.equal(depois.ule.n,12);
  const {n,dias,resultados} = depois.ule.modelos;
  assert.equal(n,11);
  assert.equal(dias,10);
  // Um dos dois relatos do dia 9 erra por uma faixa. Os demais dias acertam.
  assert.deepEqual(resultados.mfwam,{iguais:10,erro:.05});
  assert.deepEqual(resultados.gfs,{iguais:1,erro:.95});
  assert.deepEqual(resultados.gwam,{iguais:0,erro:1.05});
  assert.deepEqual(resultados.media,resultados.mfwam);
  assert.deepEqual(resultados.mix,resultados.mfwam);
  assert.deepEqual(resultados.mediana,resultados.mfwam);
  livro.apagaPessoa('1');
  assert.deepEqual(livro.acerto(AGORA).ule.modelos,{n:1,dias:1});
});

function previsaoES(data) {
  const {p,agora,ule} = previsao(data);
  p.regioes = [{id:'guarapari',uf:'ES'},{id:'baixada',uf:'SP'}];
  const x = p.praias[0];
  x.regiao = 'guarapari';
  x.hb = Array(98).fill(.75);
  x.mix_es_cm = Array(98).fill(75);
  x.modelos_cm = {mfwam:Array(98).fill(50)};
  ule.mfwam.fill(.5);
  return {agora,p,x,ule};
}

test('só o mix publicado na praia do ES pontua, sem completar lacunas nem alterar SP', async t => {
  const {livro,db} = site();
  t.after(()=>db.close());
  const mare = new Mare(livro,{transactionSync:f=>f()});
  const {agora,p,x} = previsaoES('2027-01-01');
  p.praias.push({...x,id:'tombo',regiao:'baixada'});
  p.comparacao.praias.tombo = p.comparacao.praias.ule;
  p.ondas = {reserva:true}; // outro pico entrou em reserva
  p.praias.push({...x,id:'ubu',fonte_ondas:'GFS Wave da NOAA'});
  x.mix_es_cm[14]=null; // às 5h não houve mix
  x.modelos_cm.mfwam[15]=null;
  x.mix_es_cm[16]=74; // não foi o que saiu no site
  x.modelos_cm.mfwam[17]=54.5;
  x.modelos_cm.mfwam[18]=900;
  x.modelos_cm.mfwam[27]=165;
  for (const altera of [{ondas:{velho:true}}, {vento:{velho:true}}, {regioes:[]},
      {gerado_em:new Date(agora+1).toISOString()}, {gerado_em:'2026-12-31T02:59Z'}]) {
    assert.equal(rodada({...p,...altera},agora).praias[0].mix_es,undefined);
  }
  await mare.prepara(rodada(p,agora));
  const ler = () => livro.todos('SELECT praia,hora,mfwam,mix_es FROM mix_es_vespera ORDER BY hora');
  const primeira=ler();
  assert.deepEqual(primeira.map(r=>r.hora),[10,11,12,13,14,15,16,17,18]);
  assert.ok(primeira.every(r=>r.praia==='ule' && r.mix_es===.75));
  assert.equal(primeira.at(-1).mfwam,1.65);
  assert.equal(livro.um("SELECT COUNT(*) AS n FROM modelos_vespera WHERE praia='tombo'").n,14);
  assert.equal(livro.um("SELECT COUNT(*) AS n FROM vespera WHERE praia='tombo'").n,14);
  const nova=previsaoES('2027-01-01');
  nova.x.modelos_cm.mfwam.fill(100);
  await mare.prepara(rodada(nova.p,agora));
  assert.deepEqual(ler(),primeira);
  const posterior=previsaoES('2027-04-02');
  await mare.prepara(rodada(posterior.p,posterior.agora));
  assert.equal(livro.um("SELECT hora FROM mix_es_vespera WHERE data='2027-01-01'"),undefined);
});

test('dupla do ES independe do GWAM e dos seis, com a mesma seleção de relatos e peso por dia', async t => {
  const {livro,db,pede} = site();
  t.after(()=>db.close());
  const mare = new Mare(livro,{transactionSync:f=>f()});
  const conta = (id,data,hora,opcoes={})=>livro.conta(id,{...RELATO,data,hora,...opcoes},Date.parse(data));
  for (let dia=1;dia<=10;dia++) {
    const data = '2026-12-'+String(dia).padStart(2,'0');
    const {agora,p,x,ule} = previsaoES(data);
    if (dia < 10) ule.gwam.fill(null);
    x.mix_es_cm[18]=null;
    await mare.prepara(rodada(p,agora));
    conta('1',data,7);
  }
  const dia='2026-12-09';
  conta('1',dia,8,{privado:true});
  conta('2',dia,5,{tamanho:'Joelho'});
  conta('3',dia,7);
  conta('3',dia,9); // o relato elegível mais recente foi numa hora sem mix
  conta('4',dia,8);
  const id=livro.um('SELECT MAX(id) AS id FROM relatos').id;
  for (const autor of ['a','b','c']) livro.marca('denuncias',{id:autor},id);
  const antes=await pede('GET','acerto',{agora:Date.parse('2026-12-10T02:59Z')});
  assert.deepEqual(antes.ule.mix_es,{n:10,dias:9});
  const depois=await pede('GET','acerto');
  assert.equal(depois.ule.n,12);
  assert.deepEqual(depois.ule.modelos,{n:1,dias:1});
  assert.deepEqual(depois.ule.mix_es,{n:11,dias:10,resultados:{
    mfwam:{iguais:1,erro:.95},mix_es:{iguais:10,erro:.05}}});
  livro.apagaPessoa('1');
  assert.deepEqual(livro.acerto(AGORA).ule.mix_es,{n:1,dias:1});
});

test('migração do placar preserva a véspera e os seis candidatos antigos sem retroagir', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE vespera (data TEXT, praia TEXT, hora INTEGER, hb REAL, PRIMARY KEY(data,praia,hora));
    CREATE TABLE modelos_vespera (data TEXT, praia TEXT, hora INTEGER, mfwam REAL, gfs REAL, gwam REAL,
      media REAL, mediana REAL, mix REAL, PRIMARY KEY(data,praia,hora));
    INSERT INTO vespera VALUES ('2026-12-23','ule',7,1.2);
    INSERT INTO modelos_vespera VALUES ('2026-12-23','ule',7,.9,.7,.8,.8,.8,.86);`);
  const sql = {exec(q,...v) { const l=db.prepare(q).all(...v); return {toArray:()=>l}; }};
  const livro = new Livro(sql);
  const mare = new Mare(livro,{transactionSync:f=>f()});
  const {p,agora}=previsaoES('2026-12-23');
  await mare.prepara(rodada(p,agora));
  livro.conta('1',RELATO,AGORA);
  const aberto = new Livro(sql);
  assert.equal(aberto.um('SELECT mix FROM modelos_vespera WHERE hora=7').mix,.86);
  assert.equal(aberto.um('SELECT hb FROM vespera WHERE hora=7').hb,1.2);
  assert.deepEqual(aberto.acerto(AGORA).ule,{n:1,dias:1,iguais:0,acima:0,abaixo:1,modelos:{n:1,dias:1}});
});
