// Confere o comprovante que o Google entrega ao navegador (um JWT assinado). Só passa se a assinatura
// for do Google, se tiver sido emitido para este site e se ainda estiver no prazo.
const CHAVES = 'https://www.googleapis.com/oauth2/v3/certs';
let guardadas = { url: '', ate: 0, chaves: [] };

const bytes = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const abre = t => JSON.parse(new TextDecoder().decode(bytes(t)));

async function chave(kid, url, agora, busca) {
  const acha = () => guardadas.url === url && guardadas.chaves.find(c => c.kid === kid);
  if (guardadas.url !== url || agora > guardadas.ate || !acha()) {
    const r = await busca(url);
    if (!r.ok) throw Error('o Google não entregou as chaves');
    guardadas = { url, ate: agora + 36e5, chaves: (await r.json()).keys || [] };
  }
  return acha();
}

export async function confereGoogle(credencial, cliente, { agora = Date.now(), busca = fetch, identificar = false, chaves = CHAVES } = {}) {
  const partes = String(credencial || '').split('.');
  if (partes.length !== 3 || credencial.length > 5000 || !cliente) return null;
  let cabeca, dados;
  try { cabeca = abre(partes[0]); dados = abre(partes[1]); } catch { return null; }
  if (cabeca.alg !== 'RS256') return null;
  const c = await chave(cabeca.kid, chaves, agora, busca);
  if (!c) return null;
  const k = await crypto.subtle.importKey('jwk', { kty: c.kty, n: c.n, e: c.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, bytes(partes[2]), new TextEncoder().encode(`${partes[0]}.${partes[1]}`))) return null;
  const s = agora / 1000;
  if (dados.aud !== cliente || !['accounts.google.com', 'https://accounts.google.com'].includes(dados.iss)) return null;
  if (!(dados.exp > s - 60) || dados.iat > s + 300 || typeof dados.sub !== 'string' || !dados.sub) return null;
  return { ...(identificar && dados.email_verified === true ? { email: dados.email } : {}), sub: dados.sub, nome: String(dados.given_name || dados.name || 'Surfista') };
}
