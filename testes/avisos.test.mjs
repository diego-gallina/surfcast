import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Livro } from '../nuvem/livro.js';
import { Mare, escolhe, rodada } from '../nuvem/mare.js';
import { gera, envia, valida } from '../nuvem/push.js';
import { createECDH, randomBytes, hkdfSync, createDecipheriv } from 'node:crypto';

const data='2026-12-24';
const praia=(id,nota)=>({id,nome:id,j:{nota,ini:5,fim:8,hb:1,vento:'terral'},ondas:[.6]});
const r={data,praias:[praia('ule',6),praia('tombo',8)]};
test('aviso só dos picos escolhidos, nota inclusiva e uma sugestão por dia',()=>{
  assert.equal(escolhe(r,['ule'],6).id,'ule');
  assert.equal(escolhe(r,['ule'],6.1),null);
  assert.equal(escolhe(r,['ule','tombo'],0).id,'tombo');
  assert.equal(escolhe(r,['ubu'],0),null);
  const p={dias:[{data}],praias:[],gerado_em:'2026-12-23T17:00:00Z'};
  assert.equal(rodada(p,Date.parse('2026-12-23T21:00:00Z')).data,data);
  p.gerado_em='2026-12-21T17:00:00Z';
  assert.equal(rodada(p,Date.parse('2026-12-23T21:00:00Z')),null);
});

test('Web Push aceita só serviços de entrega e abre no destinatário de teste',async()=>{
  const dest=createECDH('prime256v1'), pub=dest.generateKeys(), auth=randomBytes(16);
  const s={endpoint:'https://fcm.googleapis.com/fcm/send/exemplo',keys:{p256dh:pub.toString('base64url'),auth:auth.toString('base64url')}};
  assert.ok(await valida(s));
  assert.ok(await valida({...s,endpoint:'https://wns2-test.notify.windows.com/w/?token=exemplo12345'}));
  assert.equal(await valida({...s,endpoint:'https://wns2-test.notify.windows.com/w/'}),false);
  for (const endpoint of ['https://example.org/nao-enviar','http://fcm.googleapis.com/fcm/send/exemplo','https://push.apple.com.example.org/exemplo/teste'])
    assert.equal(await valida({...s,endpoint}),false);
  const msg=escolhe(r,['ule'],6);
  assert.equal(await envia(await gera(),s,msg,async(url,op)=>{
    assert.equal(url,s.endpoint);
    assert.match(op.headers.Authorization,/^vapid t=.+, k=.+/);
    const b=Buffer.from(op.body), as=b.subarray(21,86), salt=b.subarray(0,16);
    const ikm=hkdfSync('sha256',dest.computeSecret(as),auth,Buffer.concat([Buffer.from('WebPush: info\0'),pub,as]),32);
    const derive=(tipo,n)=>hkdfSync('sha256',ikm,salt,'Content-Encoding: '+tipo+'\0',n);
    const dec=createDecipheriv('aes-128-gcm',derive('aes128gcm',16),derive('nonce',12));
    dec.setAuthTag(b.subarray(-16));
    const recebido=Buffer.concat([dec.update(b.subarray(86,-16)),dec.final()]);
    assert.equal(recebido.at(-1),2);
    assert.deepEqual(JSON.parse(recebido.subarray(0,-1)),msg);
    return new Response(null,{status:201});
  }),201);
});

test('a véspera fica congelada, diário privado não entra na precisão e apagar remove avisos',async()=>{
  const db=new DatabaseSync(':memory:');
  const livro=new Livro({exec(q,...v){const a=db.prepare(q).all(...v);return {toArray:()=>a}}});
  const m=new Mare(livro,{transactionSync:f=>f(),setAlarm:async()=>{}});
  const hoje=new Date().toISOString().slice(0,10);
  const regra={picos:['ule'],nota:6,destino:'a',inscricao:{}};
  await m.ajuste('1','salvar',regra);
  await m.prepara({...r,data:hoje});
  assert.ok(livro.um('SELECT fila FROM avisos').fila);
  await m.prepara({data:hoje,praias:[{...praia('ule',5),ondas:[1.9]}]});
  assert.equal(livro.um('SELECT fila FROM avisos').fila,null);
  const sessao={praia:'ule',hora:5,data:hoje,tamanho:'Joelho',agua:'Boa',nota:6,texto:'Sol'};
  livro.conta('1',{...sessao,privado:true},Date.now());
  assert.equal(livro.diario('1')[0].privado,1);
  assert.equal(livro.diario('2').length,0);
  assert.deepEqual(livro.acerto(),{});
  livro.conta('2',sessao,Date.now());
  assert.deepEqual(livro.acerto(),{ule:{iguais:1,n:1}});
  livro.apagaPessoa('1');
  assert.equal(livro.diario('1').length,0);
  assert.deepEqual(await m.ajuste('1','ler',regra),{});
  db.close();
})
