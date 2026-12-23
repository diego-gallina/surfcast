import { el, botao, n1 } from './pecas.js';

export async function avisos({api,praias,uf,praia,favoritas,abre,caixa}) {
  if (!('Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator))
    return abre('Avisos do mar',el('p',{},'Este navegador não tem avisos. No iPhone, adicione o site à Tela de Início e abra pelo ícone.'));
  const status=el('p',{role:'status'},'Buscando seus avisos…');
  abre('Avisos do mar',status);
  const reg=await navigator.serviceWorker.register('/sw.js');
  const {chave}=await api('GET','avisos');
  let sub=await reg.pushManager.getSubscription();
  const pede=(acao,d={})=>api('POST','avisos',{acao,destino:sub.endpoint,...d});
  const atual=sub ? await pede('ler') : {};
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
  const local=botao({class:'simples'},executa(async()=>{
    const sw=await navigator.serviceWorker.ready;
    await sw.showNotification('Dá Pra Cair · teste local',{body:'Se apareceu, a tela tá recebendo. Ainda falta ligar os avisos do mar.',icon:'/icone.svg',tag:'teste-local',data:location.origin+'/',requireInteraction:true});
    status.textContent='Teste local enviado à tela. Os avisos com a aba fechada continuam desligados.';
  }),'Testar só a tela');
  local.hidden=true;
  const salvar=botao({class:'botao'},executa(async()=>{
    if (!escolhidas.size) { status.textContent='Marque pelo menos um pico.'; return; }
    if (Notification.permission!=='granted' && await Notification.requestPermission()!=='granted') {
      status.textContent='Pra receber, libere as notificações deste site.'; return;
    }
    const sw=await navigator.serviceWorker.ready;
    try { sub ||= await sw.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(chave.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))}); }
    catch(e) {
      local.hidden=Notification.permission!=='granted';
      status.textContent=Notification.permission==='denied'?'Libere as notificações nas permissões deste site.':
        e.name==='AbortError'?(/SERVICE_NOT_AVAILABLE|network error/i.test(e.message)?'Serviço de avisos fora do ar. ': /registration failed/i.test(e.message)?'O navegador recusou o registro. ':'Não deu pra ligar os avisos. ')+'Usa Brave? Nas configurações, busque “push”, ligue as mensagens push do Google e reinicie o Brave. Depois, tente de novo.':'Não deu pra conectar aos avisos. Confira a conexão e tente de novo.';
      return;
    }
    await pede('salvar',{inscricao:sub.toJSON(),picos:[...escolhidas],nota:+faixa.value});
    status.textContent='Tudo certo neste aparelho. Dá pra testar agora.';
    local.hidden=true;
    ligado(true);
  }),'Ativar avisos');
  const testar=botao({class:'simples'},executa(async()=>{
    await pede('teste'); status.textContent='Teste agendado. Pode fechar a aba. O aviso sai em 30 segundos.';
  }),'Testar em 30 s');
  const tirar=botao({class:'simples'},executa(async()=>{
    await pede('tirar'); await sub.unsubscribe(); sub=null;
    if ('caches' in window) await caches.delete('avisos-v1').catch(()=>{});
    ligado(false); status.textContent='Avisos desligados neste aparelho.';
  }),'Desligar');
  function ligado(sim) {
    testar.hidden=tirar.hidden=!sim;
    salvar.textContent=sim?'Salvar ajustes':'Ativar avisos';
  }
  ligado(!!atual.picos);
  status.textContent=atual.picos?'Avisos ligados neste aparelho.':'Você escolhe quando vale o toque.';
  if (atual.picos && 'caches' in window) {
    const ultimo=await caches.match('/ultimo-teste').catch(()=>null);
    if (ultimo) {
      const t=Number(await ultimo.text());
      if (Date.now()-t<3600000) status.textContent='Este navegador exibiu o teste às '+new Date(t).toLocaleTimeString('pt-BR')+'.';
    }
  }
  const painel=el('div',{class:'painel-avisos'},
    el('p',{},'Às 18h, um aviso com o melhor pico de amanhã entre os que você marcar.'),resumo,lista,
    nota,faixa,el('div',{class:'op-aviso'},...[0,6,7.5,9].map(v=>botao({class:'simples'},()=>{faixa.value=v;pinta()},v===0?'Todo dia':v===6?'6 · Sugestão':n1(v)))),
    el('div',{class:'op-aviso'},salvar,local,testar,tirar));
  abre('Avisos do mar',painel,status);
}
