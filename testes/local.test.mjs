import test from 'node:test';
import assert from 'node:assert/strict';
import { amanha, criaLocal, melhorLocal } from '../site/aviso-local.js';

const inicio=Date.parse('2026-12-23T21:00:00Z');
const pico=(id,nota)=>({id,nome:id,dias:[{nota,ini:5,fim:8,hb:1,vento:'terral'}]});
const p={gerado_em:'2026-12-23T15:00:00Z',dias:[{data:'2026-12-24'}],praias:[pico('ule',6),pico('tombo',8)]};
const regra={picos:['ule'],nota:6};

test('aviso com site aberto respeita o horário de Brasília, os picos e a nota',()=>{
  assert.equal(amanha(inicio-1),null);
  assert.equal(amanha(inicio),'2026-12-24');
  assert.equal(amanha(inicio+6*36e5-1),'2026-12-24');
  assert.equal(amanha(inicio+6*36e5),null);
  assert.equal(melhorLocal(p,regra,inicio).id,'ule');
  assert.equal(melhorLocal(p,{...regra,nota:6.1},inicio),null);
  assert.equal(melhorLocal(p,{picos:['ule','tombo'],nota:0},inicio).id,'tombo');
  assert.equal(melhorLocal({...p,dias:[]},regra,inicio),null);
  for (const invalida of [{ondas:{velho:true}},{vento:{velho:true}},
    {gerado_em:'2026-12-22T21:00:00Z'},{gerado_em:'2026-12-23T21:01:00Z'},{gerado_em:null}])
    assert.equal(melhorLocal({...p,...invalida},regra,inicio),null);
});

// Navegador simulado, sem rede ou ajustes no aparelho de quem roda os testes.
function ambiente(t) {
  const dados=new Map(), tela=[], estado={agora:inicio-1000,eu:{},sub:null};
  const sw={pushManager:{getSubscription:async()=>estado.sub},showNotification:async(titulo,op)=>tela.push({titulo,...op})};
  const ambiente={
    localStorage:{getItem:k=>dados.get(k)??null,setItem:(k,v)=>dados.set(k,v),removeItem:k=>dados.delete(k)},
    location:{origin:'https://surf.dgo.fi'},Notification:{permission:'granted'},
    window:new EventTarget(),document:new EventTarget(),navigator:{serviceWorker:{getRegistration:async()=>sw}},
    fetch:async()=>({ok:true,json:async()=>estado.rodada??p})
  };
  for (const [k,v] of Object.entries(ambiente)) {
    const antigo=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{value:v,configurable:true});
    t.after(()=>antigo?Object.defineProperty(globalThis,k,antigo):delete globalThis[k]);
  }
  t.mock.method(Date,'now',()=>estado.agora);
  const aberto=criaLocal(async()=>({eu:estado.eu}),()=>p);
  t.after(()=>aberto.desligar(true));
  aberto.iniciar();
  const volta=async()=>{
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(resolve=>setImmediate(resolve));
  };
  return {aberto,estado,tela,volta};
}

test('ao reabrir a aba há no máximo um aviso por dia, e desligar interrompe a regra',async t=>{
  const {aberto,estado,tela,volta}=ambiente(t);
  assert.equal(aberto.ler(),null);
  aberto.salvar(['ule'],6);
  await volta();
  assert.equal(tela.length,0);
  estado.agora=inicio+20*60000;
  await volta();
  assert.equal(tela.length,1);
  assert.equal(tela[0].data,'https://surf.dgo.fi/?dia=2026-12-24#ule');
  aberto.salvar(['tombo'],6);
  await volta();
  assert.equal(tela.length,1);
  aberto.desligar(true);
  await volta();
  assert.equal(aberto.ler(),null);
  assert.equal(tela.length,1);
});

test('inscrição push ou fim da sessão cancela o modo local sem notificar',async t=>{
  const {aberto,estado,tela,volta}=ambiente(t);
  estado.agora=inicio;
  estado.sub={};
  aberto.salvar(['ule'],6);
  await volta();
  assert.equal(aberto.ler(),null);
  estado.sub=null;
  estado.eu=null;
  aberto.salvar(['ule'],6);
  await volta();
  assert.equal(aberto.ler(),null);
  assert.equal(tela.length,0);
});

test('aba suspensa revalida os dados e não dispara uma previsão antiga ao voltar',async t=>{
  const {aberto,estado,tela,volta}=ambiente(t);
  aberto.salvar(['ule'],6);
  estado.agora=inicio+30*60000;
  estado.rodada={...p,gerado_em:'2026-12-23T21:20:00Z',praias:[pico('ule',2)]};
  await volta();
  await volta();
  assert.equal(tela.length,0);
  estado.agora=inicio+6*36e5;
  estado.rodada=p;
  await volta();
  assert.equal(tela.length,0);
});
