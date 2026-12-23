// Web Push (RFC 8291, 8292). A chave privada fica só no Caderno.
const texto = s => new TextEncoder().encode(s);
const junta = (...partes) => Uint8Array.from(partes.flatMap(p => Array.from(new Uint8Array(p))));
const cod = a => btoa(String.fromCharCode(...new Uint8Array(a))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
const dec = s => Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')), c => c.charCodeAt(0));
const curva = name => ({ name, namedCurve:'P-256' });

export async function gera() {
  const par = await crypto.subtle.generateKey(curva('ECDSA'), true, ['sign','verify']);
  return { publica:cod(await crypto.subtle.exportKey('raw', par.publicKey)), privada:await crypto.subtle.exportKey('jwk', par.privateKey) };
}

export async function valida(s) {
  try {
    const u = new URL(s.endpoint);
    if (u.protocol !== 'https:' || u.port || u.username || u.password || u.hash ||
        !/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)?push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(u.hostname)) return false;
    if (u.pathname.length < 10 && !(u.hostname.endsWith('.notify.windows.com') &&
        u.pathname==='/w/' && u.searchParams.get('token')?.length>=10)) return false;
    if (dec(s.keys.auth).length !== 16 || dec(s.keys.p256dh).length !== 65) return false;
    await crypto.subtle.importKey('raw', dec(s.keys.p256dh), curva('ECDH'), false, []);
    return true;
  } catch { return false; }
}
async function deriva(ikm, salt, info, n) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info}, k, n);
}
export async function envia(chaves, s, aviso, manda = fetch) {
  const token = cod(texto('{"typ":"JWT","alg":"ES256"}')) + '.' + cod(texto(JSON.stringify({
    aud:new URL(s.endpoint).origin, exp:Math.floor(Date.now()/1000)+3600, sub:'https://surf.dgo.fi/privacidade.html'
  })));
  const chave = await crypto.subtle.importKey('jwk',chaves.privada,curva('ECDSA'),false,['sign']);
  const sig = await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},chave,texto(token));
  const par = await crypto.subtle.generateKey(curva('ECDH'),true,['deriveBits']);
  const as = await crypto.subtle.exportKey('raw',par.publicKey), ua = dec(s.keys.p256dh);
  const publicKey = await crypto.subtle.importKey('raw',ua,curva('ECDH'),false,[]);
  const segredo = await crypto.subtle.deriveBits({name:'ECDH',public:publicKey},par.privateKey,256);
  const ikm = await deriva(segredo,dec(s.keys.auth),junta(texto('WebPush: info\0'),ua,as),256);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriva(ikm,salt,texto('Content-Encoding: aes128gcm\0'),128);
  const iv = await deriva(ikm,salt,texto('Content-Encoding: nonce\0'),96);
  const aes = await crypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt']);
  const dado = await crypto.subtle.encrypt({name:'AES-GCM',iv},aes,junta(texto(JSON.stringify(aviso)),[2]));
  // Um aparelho desconectado só deve receber o aviso até meia-noite de Brasília.
  const ttl = aviso.teste ? 90 : Math.max(0, Math.min(21600, Math.floor((Date.parse(aviso.data+'T03:00:00Z')-Date.now())/1000)));
  const r = await manda(s.endpoint,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),
    headers:{Authorization:'vapid t='+token+'.'+cod(sig)+', k='+chaves.publica,
      'Content-Type':'application/octet-stream','Content-Encoding':'aes128gcm',TTL:String(ttl)},
    body:junta(salt,[0,0,16,0,65],as,dado)});
  await r.body?.cancel();
  return r.status;
}
