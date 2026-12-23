import { el, botao, n1 } from './pecas.js';

export async function avisos({api,praias,uf,praia,favoritas,abre,caixa,aberto}) {
  if (!('Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator))
    return abre('Avisos do mar',el('p',{},'Este navegador não tem avisos. No iPhone, adicione o site à Tela de Início e abra pelo ícone.'));
  const status=el('p',{role:'status'},'Buscando seus avisos…');
  abre('Avisos do mar',status);
  const reg=await navigator.serviceWorker.register('/sw.js');
  const {chave}=await api('GET','avisos');
  let sub=await reg.pushManager.getSubscription();
  const pede=(acao,d={})=>api('POST','avisos',{acao,destino:sub.endpoint,...d});
  const completo=sub ? await pede('ler') : {};
  if (sub && aberto.ler()) aberto.desligar();
  let soAberto=!!aberto.ler();
  const atual=soAberto ? aberto.ler() : completo;
  if (!caixa.open || !status.isConnected) return;
  const escolhidas=new Set(atual.picos || (favoritas.length ? favoritas : [praia]));
  const lista=el('div',{class:'picos'});
  const todos=praias.slice().sort((a,b)=>Number(escolhidas.has(b.id))-Number(escolhidas.has(a.id)) || Number(uf(b.id)===uf(praia))-Number(uf(a.id)===uf(praia)));
  const resumo=el('strong',{});
  const conta=()=>{resumo.textContent=escolhidas.size+' '+(escolhidas.size===1?'pico':'picos')};
  for (const p of todos) {
    const b=el('input',{type:'checkbox',value:p.id});
    b.checked=escolhidas.has(p.id);
    b.onchange=()=>{if(b.checked) escolhidas.add(p.id); else escolhidas.delete(p.id); conta()};
    lista.append(el('label',{},b,p.nome+' · '+uf(p.id)));
  }
  conta();
  const faixa=el('input',{type:'range',min:0,max:10,step:.1,value:atual.nota ?? 6,'aria-label':'Nota mínima'});
  const nota=el('strong',{}), pinta=()=>{nota.textContent=+faixa.value?'A partir de '+n1(+faixa.value)+'/10':'Todo dia, com qualquer nota'};
  faixa.oninput=pinta; pinta();
  const executa=f=>async()=>{
    if (painel.inert) return;
    painel.inert=true; status.textContent='Só um instante…';
    try { await f(); }
    catch(e) { status.textContent=e.dito?e.message:Notification.permission==='denied'?'Libere as notificações nas permissões deste site.':'Não deu pra ligar. Confira a conexão e a permissão do navegador.'; }
    finally { painel.inert=false; }
  };
  const modo=el('strong',{});
  const local=botao({class:'simples'},executa(async()=>{
    const sw=await navigator.serviceWorker.ready;
    await sw.showNotification('Teste · só com o site aberto',{body:'Este teste só confere a tela. Com a aba fechada, o aviso não chega.',icon:'/icone.svg',tag:'teste-local',data:location.origin+'/',requireInteraction:true});
    status.textContent='Foi só um teste de tela. Com a aba fechada, os avisos estão desligados.';
  }),'Testar só a tela');
  const alternativo=botao({class:'simples'},executa(async()=>{
    if (!escolhidas.size) { status.textContent='Marque pelo menos um pico.'; return; }
    if (Notification.permission!=='granted') { status.textContent='Libere as notificações deste site.'; return; }
    if (await reg.pushManager.getSubscription()) {
      status.textContent='Já tem uma inscrição. Feche e abra os avisos de novo.'; return;
    }
    aberto.salvar([...escolhidas],+faixa.value);
    soAberto=true;
    ligado(false);
    status.textContent='Deixe o site aberto. Se a aba dormir, a gente confere quando você voltar, até meia-noite.';
  }),'Ativar só com o site aberto');
  const salvar=botao({class:'botao'},executa(async()=>{
    if (!escolhidas.size) { status.textContent='Marque pelo menos um pico.'; return; }
    if (Notification.permission!=='granted' && await Notification.requestPermission()!=='granted') {
      status.textContent='Pra receber, libere as notificações deste site.'; return;
    }
    const sw=await navigator.serviceWorker.ready;
    try { sub ||= await sw.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(chave.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))}); }
    catch(e) {
      ligado(false,Notification.permission==='granted');
      status.textContent=Notification.permission==='denied'?'Libere as notificações nas permissões deste site.':
        e.name==='AbortError'?'O navegador recusou o registro. No Brave, busque “push” nas configurações, ligue as mensagens do Google e reinicie.':'Não deu pra conectar aos avisos. Confira a conexão e tente de novo.';
      return;
    }
    await pede('salvar',{inscricao:sub.toJSON(),picos:[...escolhidas],nota:+faixa.value});
    aberto.desligar();
    soAberto=false;
    status.textContent='Inscrição salva. Teste agora e feche a aba.';
    ligado(true);
  }),'Ativar avisos');
  const testar=botao({class:'simples'},executa(async()=>{
    await pede('teste'); status.textContent='Pode fechar a aba. Em 30 segundos, procure “Avisos ligados 🌊”.';
  }),'Testar com a aba fechada');
  const tirar=botao({class:'simples'},executa(async()=>{
    if (soAberto) { aberto.desligar(); soAberto=false; }
    else {
      await pede('tirar'); await sub.unsubscribe(); sub=null;
      if ('caches' in window) await caches.delete('avisos-v1').catch(()=>{});
    }
    ligado(false); status.textContent='Avisos desligados neste aparelho.';
  }),'Desligar');
  function ligado(sim,recusado=false) {
    modo.textContent=sim?'Ligado até com a aba fechada':soAberto?'Ligado só com o site aberto':'Avisos desligados';
    testar.hidden=!sim;
    tirar.hidden=!sim && !soAberto;
    alternativo.hidden=local.hidden=sim || !(soAberto || recusado);
    alternativo.textContent=soAberto?'Salvar ajustes':'Ativar só com o site aberto';
    salvar.textContent=sim?'Salvar ajustes':soAberto || recusado?'Tentar com a aba fechada':'Ativar avisos';
  }
  ligado(!!completo.picos);
  status.textContent=soAberto?'Se fechar o site, o aviso não chega.':completo.picos?'Dá pra testar fechando a aba.':'Você escolhe quando vale o toque.';
  if (completo.picos && 'caches' in window) {
    const ultimo=await caches.match('/ultimo-teste').catch(()=>null);
    if (ultimo) {
      const t=Number(await ultimo.text());
      if (Date.now()-t<3600000) status.textContent='Este navegador exibiu o teste às '+new Date(t).toLocaleTimeString('pt-BR')+'.';
    }
  }
  const painel=el('div',{class:'painel-avisos'},
    modo,el('p',{},'Às 18h de Brasília, o melhor pico de amanhã entre os que você marcar.'),resumo,lista,
    nota,faixa,el('div',{class:'op-aviso'},...[0,6,7.5,9].map(v=>botao({class:'simples'},()=>{faixa.value=v;pinta()},v===0?'Todo dia':v===6?'6 · Sugestão':n1(v)))),
    el('div',{class:'op-aviso'},salvar,alternativo,local,testar,tirar));
  abre('Avisos do mar',painel,status);
}
