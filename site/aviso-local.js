import { n1, rapido } from './pecas.js';

// No horário dos dois litorais, a janela vai das 18h até a virada do dia.
export function amanha(agora) {
  const local=new Date(agora-3*36e5);
  return local.getUTCHours()<18 ? null : new Date(agora+21*36e5).toISOString().slice(0,10);
}

function recente(p,agora) {
  const idade=agora-Date.parse(p?.gerado_em);
  return idade>=0 && idade<24*36e5 && !p.ondas?.velho && !p.vento?.velho;
}

export function melhorLocal(p,regra,agora) {
  const data=amanha(agora);
  if (!data || !regra || !recente(p,agora)) return null;
  const d=p.dias.findIndex(x=>x.data===data);
  if (d<0) return null;
  let melhor;
  for (const praia of p.praias) {
    const j=praia.dias[d];
    if (!regra.picos.includes(praia.id) || !Number.isFinite(j?.nota) || j.nota<regra.nota) continue;
    if (!melhor || j.nota>melhor.j.nota) melhor={praia,j};
  }
  if (!melhor) return null;
  const {praia,j}=melhor;
  return {data,id:praia.id,titulo:praia.nome+' · '+data.slice(8)+'/'+data.slice(5,7)+' · '+n1(j.nota)+'/10',
    texto:rapido(j)+' · '+n1(j.hb)+' m · '+j.vento};
}

const chave='avisos-aberto-v1', ultimo='avisos-aberto-dia';

export function criaLocal(api,previsao) {
  let timer, ativo=false, consultado=Date.now(), rodada;
  function ler() {
    try { return JSON.parse(localStorage.getItem(chave)); } catch { return null; }
  }
  function desligar(saiu=false) {
    clearTimeout(timer);
    try {
      localStorage.removeItem(chave);
      if (saiu) localStorage.removeItem(ultimo);
    } catch { /* O navegador não oferece armazenamento local. */ }
  }
  async function conferir() {
    const regra=ler(), data=amanha(Date.now());
    if (!regra || !data || localStorage.getItem(ultimo)===data || Notification.permission!=='granted') return;
    const sw=await navigator.serviceWorker.getRegistration();
    if (!sw || await sw.pushManager.getSubscription()) return desligar();
    let p=previsao?.();
    if (rodada && !(Date.parse(p?.gerado_em)>Date.parse(rodada.gerado_em))) p=rodada;
    if (!recente(p,Date.now()) || Date.now()-consultado>=15*60000) {
      const r=await fetch('dados/previsao.json',{cache:'no-cache'});
      if (!r.ok) return;
      p=rodada=await r.json();
      consultado=Date.now();
    }
    const aviso=melhorLocal(p,regra,Date.now());
    if (!aviso) return;
    if (!(await api('GET','eu')).eu) return desligar(true);
    // Não use uma escolha antiga se outra aba a alterou durante a consulta.
    if (ler()?.versao!==regra.versao || amanha(Date.now())!==aviso.data || !recente(p,Date.now()) ||
        localStorage.getItem(ultimo)===aviso.data) return;
    const url=new URL('/',location.origin);
    url.searchParams.set('dia',aviso.data);
    url.hash=aviso.id;
    localStorage.setItem(ultimo,aviso.data);
    try {
      await sw.showNotification(aviso.titulo,{body:aviso.texto,icon:'/icone.svg',tag:'mar-'+aviso.data,data:url.href});
    } catch (e) {
      if (localStorage.getItem(ultimo)===aviso.data) localStorage.removeItem(ultimo);
      throw e;
    }
  }
  function agenda() {
    clearTimeout(timer);
    if (!ativo || !ler()) return;
    const agora=Date.now(), data=amanha(agora);
    const proxima=new Date(agora-3*36e5).setUTCHours(21,0,0,0);
    timer=setTimeout(agenda,data ? 15*60000 : proxima-agora);
    if (!data) return;
    const tarefa=navigator.locks ? navigator.locks.request(chave,{ifAvailable:true},lock=>lock && conferir()) : conferir();
    tarefa.catch(()=>{}); // Sem rede ou aba suspensa, tenta de novo ao voltar.
  }
  function iniciar() {
    if (ativo) return;
    ativo=true;
    document.addEventListener('visibilitychange',()=>{ if (!document.hidden) agenda(); });
    window.addEventListener('pageshow',agenda);
    window.addEventListener('online',agenda);
    window.addEventListener('storage',e=>{ if (!e.key || e.key===chave) agenda(); });
    agenda();
  }
  function salvar(picos,nota) {
    localStorage.setItem(chave,JSON.stringify({picos,nota,versao:crypto.randomUUID()}));
    agenda();
  }
  return {iniciar,ler,salvar,desligar};
}
