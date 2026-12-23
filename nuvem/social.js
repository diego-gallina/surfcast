// Cada provedor tem seu próprio identificador. Nunca junte contas por nome ou e-mail.
const casa='https://surf.dgo.fi';
const config={
  facebook:{inicio:'https://www.facebook.com/v27.0/dialog/oauth',token:'https://graph.facebook.com/v27.0/oauth/access_token',perfil:'https://graph.facebook.com/v27.0/me?fields=id,name',scope:'public_profile'},
  x:{inicio:'https://x.com/i/oauth2/authorize',token:'https://api.x.com/2/oauth2/token',perfil:'https://api.x.com/2/users/me',scope:'tweet.read users.read'}
};
export const disponiveis = env => Object.keys(config).filter(k=>env[k]?.id && env[k]?.segredo);
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const sorteia=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const volta=k=>casa+'/api/login/'+k;
const cookie=(k,v)=>'__Host-mar-'+k+'='+v+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(v?600:0);
const cabecalhos={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
export async function social(pedido,k,{env,agora,busca=fetch,entrar}) {
  const url=new URL(pedido.url);
  if (url.origin!==casa || !disponiveis(env).includes(k)) return new Response(null,{status:404});
  const cfg=config[k], {id,segredo}=env[k];
  if (pedido.method==='POST') {
    if (pedido.headers.get('Origin')!==casa) return new Response(null,{status:403});
    const state=sorteia(), verificador=sorteia();
    const args=new URLSearchParams({client_id:id,redirect_uri:volta(k),state,scope:cfg.scope,response_type:'code'});
    if (k==='x') {
      args.set('code_challenge_method','S256');
      args.set('code_challenge',b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verificador))));
    }
    return Response.json({url:cfg.inicio+'?'+args},{headers:{...cabecalhos,'Set-Cookie':cookie(k,[state,verificador,agora].join('.'))}});
  }
  if (pedido.method!=='GET') return new Response(null,{status:405});
  const h=new Headers({...cabecalhos,'Set-Cookie':cookie(k,''),Location:'/?entrada=erro'});
  const dados=(pedido.headers.get('Cookie')||'').split(/;\s*/).find(v=>v.startsWith('__Host-mar-'+k+'='))?.split('=')[1];
  const [estado,verificador,t]=(dados||'').split('.');
  const code=url.searchParams.get('code');
  const falha=(!code?'cancelado':!estado||!verificador?'cookie':estado!==url.searchParams.get('state')?'estado':!(agora>=+t && agora-Number(t)<600000)?'prazo':'');
  if (falha) {
    h.set('Location','/?entrada=erro&motivo='+k+'-'+falha+'-000');
    return new Response(null,{status:303,headers:h});
  }
  let etapa='acesso';
  try {
    const body=new URLSearchParams({code,redirect_uri:volta(k),grant_type:'authorization_code'});
    const headers={'Content-Type':'application/x-www-form-urlencoded'};
    if (k==='x') {
      headers.Authorization='Basic '+btoa(id+':'+segredo);
      body.set('code_verifier',verificador);
    } else {
      body.set('client_id',id); body.set('client_secret',segredo);
    }
    const chama=async (u,op)=>{
      etapa=u===cfg.perfil?'perfil':'acesso';
      const r=await busca(u,{...op,redirect:'manual',signal:AbortSignal.timeout(8000)});
      if (!r.ok) {
        h.set('Location','/?entrada=erro&motivo='+k+'-'+etapa+'-'+r.status);
        throw Error();
      }
      return r.json();
    };
    const {access_token}=await chama(cfg.token,{method:'POST',headers,body});
    if (!access_token) throw Error();
    const pessoa=await chama(cfg.perfil,{headers:{Authorization:'Bearer '+access_token}});
    const p=k==='x'?pessoa.data:pessoa;
    if (!/^\d{1,32}$/.test(p?.id) || typeof p.id!=='string') throw Error();
    etapa='sessao';
    const sessao=await entrar(k+':'+p.id,String(p.name||'Surfista').trim().split(/\s/)[0]);
    h.append('Set-Cookie',sessao);
    h.set('Location','/');
  } catch {
    if (h.get('Location')==='/?entrada=erro') h.set('Location','/?entrada=erro&motivo='+k+'-'+etapa+'-000');
  }
  return new Response(null,{status:303,headers:h});
}
