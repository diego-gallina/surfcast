// As rotas de /api. Tudo que chega do navegador é conferido aqui antes de ir pro livro.
import { disponiveis, social } from './social.js';
import { valida } from './push.js';
import { confereGoogle } from './google.js';
import { PRAZO, Recusa } from './livro.js';

const TAMANHOS = ['Lisa', 'Canela', 'Joelho', 'Cintura', 'Peito', 'Ombro', 'Cabeça', 'Acima da cabeça'];
const AGUAS = ['Lisinha', 'Boa', 'Meio mexida', 'Toda mexida'];
const BISCOITO = '__Host-cair';
const DIA = 864e5;

const json = (d, codigo = 200, extra = {}) => new Response(JSON.stringify(d), { status: codigo, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra } });
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const resumo = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const limpo = (t, max) => String(t ?? '').normalize('NFC').replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const numero = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

function biscoito(pedido) {
  const m = (pedido.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${BISCOITO}=([0-9a-f]{64})(?:;|$)`));
  return m && m[1];
}
const assa = (v, segundos) => `${BISCOITO}=${v}; Path=/; Max-Age=${segundos}; Secure; HttpOnly; SameSite=Lax`;

// Só JPEG quadrado do canvas, sem EXIF, comentários ou perfis anexos.
function avatarDe(v) {
  if (v == null) return v;
  if (typeof v === 'string' && /^mar-[0-9]$/.test(v)) return { chave: v };
  const ruim = () => { throw new Recusa('Escolha outra foto. Use JPG, PNG ou WebP.'); };
  if (typeof v !== 'string' || !v.startsWith('data:image/jpeg;base64,')) ruim();
  const foto = v.slice(23);
  if (foto.length > 32768) throw new Recusa('Foto grande demais.', 413);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(foto)) ruim();
  let s;
  try { s = atob(foto); } catch { ruim(); }
  const byte = i => s.charCodeAt(i), par = i => 256 * byte(i) + byte(i+1);
  if (par(0) !== 0xffd8 || par(s.length-2) !== 0xffd9) ruim();
  let quadro = false, scan = false, limpa = s.slice(0, 2);
  for (let i = 2; i < s.length-2;) {
    const tipo = byte(i+1), n = par(i+2);
    if (byte(i) !== 255 || !(n >= 2 && i+2+n <= s.length-2)) ruim();
    if (tipo === 0xda) {
      if (!quadro || n < 8 || i+n+2 >= s.length-2) ruim();
      for (let j = i+n+2; j < s.length-2; j++) {
        if (byte(j) === 255 && byte(j+1) !== 0 && !(byte(j+1) >= 208 && byte(j+1) <= 215)) ruim();
      }
      limpa += s.slice(i);
      scan = true; break;
    }
    // Canvas do Chromium inclui o perfil de cor. Descarte os metadados.
    if (tipo === 0xe2 && s.startsWith('ICC_PROFILE\0', i+4)) { i += 2+n; continue; }
    if (tipo === 0xc0) {
      if (quadro || n < 11 || par(i+5) !== 192 || par(i+7) !== 192) ruim();
      quadro = true;
    } else if (![0xdb,0xc4,0xdd,0xe0].includes(tipo)) ruim();
    if (tipo !== 0xe0) limpa += s.slice(i, i+2+n);
    i += 2+n;
  }
  if (!scan) ruim();
  return { chave: crypto.randomUUID(), foto: btoa(limpa) };
}

async function corpo(pedido, limite = 8000) {
  if (+pedido.headers.get('content-length') > limite) throw new Recusa('Texto grande demais.', 413);
  const t = await pedido.text();
  if (t.length > limite) throw new Recusa('Texto grande demais.', 413);
  try { const d = JSON.parse(t); if (d && typeof d === 'object') return d; } catch { /* cai na recusa */ }
  throw new Recusa('Não entendi o pedido.');
}

function confereRelato(d, praias, agora) {
  const hoje = new Date(agora - 3 * 36e5).toISOString().slice(0, 10), limite = new Date(agora - 3 * 36e5 - 7 * DIA).toISOString().slice(0, 10);
  if (!praias.has(d.praia)) throw new Recusa('Não conheço essa praia.');
  if (!/^\d{4}-\d\d-\d\d$/.test(d.data) || Number.isNaN(Date.parse(d.data)) || d.data > hoje || d.data < limite) throw new Recusa('O dia precisa ser de hoje ou da última semana.');
  if (!Number.isInteger(d.hora) || !numero(d.hora, 4, 20)) throw new Recusa('Confira a hora.');
  if (!TAMANHOS.includes(d.tamanho) || !AGUAS.includes(d.agua)) throw new Recusa('Escolha o tamanho e a água.');
  if (!numero(d.nota, 0, 10)) throw new Recusa('A nota vai de 0 a 10.');
  const v = d.previsto, ok = v && numero(v.nota, 0, 10) && numero(v.hb, 0, 15) && numero(v.tp, 0, 30) && numero(v.dir, 0, 360) && numero(v.kmh, 0, 300) && numero(v.vdir, 0, 360);
  if (Date.parse(d.data+'T'+String(d.hora).padStart(2,'0')+':00:00-03:00') > agora) throw new Recusa('Escolha uma hora que já passou.');
  return { privado: d.privado === true, praia: d.praia, data: d.data, hora: d.hora, tamanho: d.tamanho, agua: d.agua, nota: Math.round(d.nota * 2) / 2, texto: limpo(d.texto, 280), previsto: ok ? { nota: v.nota, hb: v.hb, tp: v.tp, dir: v.dir, kmh: v.kmh, vdir: v.vdir } : null };
}

// livro: o Durable Object (ou o Livro direto, nos testes). praias: Set de ids.
export async function atende(pedido, { livro, praias, cliente, admin, agora = Date.now(), google = {}, redes = {}, buscaSocial }) {
  try {
    const url = new URL(pedido.url), metodo = pedido.method, rota = url.pathname.replace(/^\/api\//, ''), chave = biscoito(pedido), marca = chave && await resumo(chave);
    // escrita só vinda da própria página: outro site não consegue usar a entrada de ninguém
    if (metodo !== 'GET' && pedido.headers.get('Origin') !== url.origin) throw new Recusa('Pedido de outro site.', 403);
    const provedor = /^login\/(facebook|x)$/.exec(rota);
    if (provedor) return social(pedido,provedor[1],{env:redes,agora,busca:buscaSocial,entrar:async(sub,nome)=>{
      const nova=hex(crypto.getRandomValues(new Uint8Array(32)));
      await livro.entra({sub,nome:limpo(nome,24)||'Surfista',favoritas:[],dono:false},await resumo(nova),agora);
      return assa(nova,PRAZO/1000);
    }});
    if (metodo === 'GET' && /^foto\/[a-f0-9-]{36}$/.test(rota)) {
      const foto = await livro.foto(rota.slice(5));
      if (!foto) throw new Recusa('Foto indisponível.', 404);
      return new Response(Uint8Array.from(atob(foto), c => c.charCodeAt(0)), { headers: {
        'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy': "default-src 'none'; sandbox"
      } });
    }
    const eu = marca ? await livro.quem(marca, agora) : null, eus = p => p && { nome: p.nome, ...(p.avatar ? { avatar: p.avatar } : {}), dono: p.dono, favoritas: p.favoritas, relatos: p.relatos };
    const lista = v => Array.isArray(v) ? [...new Set(v.filter(x => praias.has(x)))].slice(0, 40) : [];
    const precisa = () => { if (!eu) throw new Recusa('Entre na sua conta primeiro.', 401); return eu; };

    if (rota === 'diario' && metodo === 'GET') return json({sessoes:await livro.diario(precisa().id)});
    if (rota === 'acerto' && metodo === 'GET') return json(await livro.acerto());
    if (rota === 'avisos' && metodo === 'GET') { precisa(); return json({chave:await livro.publica()}); }
    if (rota === 'avisos' && metodo === 'POST') {
      const id=precisa().id, d=await corpo(pedido,6000);
      if (!['ler','salvar','teste','tirar'].includes(d.acao) || typeof d.destino!=='string' || !d.destino || d.destino.length>2400)
        throw new Recusa('Confira o aparelho.');
      if (d.acao==='salvar') {
        if (!await valida(d.inscricao) || d.destino!==d.inscricao.endpoint) throw new Recusa('Inscrição inválida.');
        if (!numero(d.nota,0,10) || !(d.picos=lista(d.picos)).length) throw new Recusa('Confira a nota e os picos.');
      }
      return json(await livro.ajuste(id,d.acao,d));
    }
    if (rota === 'eu' && metodo === 'GET') return json({ google: cliente || '', redes:disponiveis(redes), eu: eus(eu) });
    if (rota === 'relatos' && metodo === 'GET') return json({ relatos: await livro.relatos(eu) });
    if (rota === 'entrar' && metodo === 'POST') {
      const d = await corpo(pedido), p = await confereGoogle(d.credencial, cliente, { agora, ...google, identificar: !!admin });
      if (!p) throw new Recusa('O Google não confirmou a entrada. Tente de novo.', 401);
      // No Worker só a conta verificada configurada ganha moderação, mesmo após exclusão.
      const dono = admin === undefined ? undefined : !!(p.email && admin && await resumo(p.email.trim().toLowerCase()) === admin);
      const nova = hex(crypto.getRandomValues(new Uint8Array(32))), quem = await livro.entra({ dono, sub: p.sub, nome: limpo(p.nome, 24) || 'Surfista', favoritas: lista(d.favoritas) }, await resumo(nova), agora);
      return json({ google: cliente, eu: eus(quem) }, 200, { 'Set-Cookie': assa(nova, PRAZO / 1000) });
    }
    if (rota === 'sair' && metodo === 'POST') { if (marca) await livro.sai(marca); return json({ ok: true }, 200, { 'Set-Cookie': assa('', 0) }); }
    if (rota === 'eu' && metodo === 'PUT') {
      const id = precisa().id, d = await corpo(pedido, 34000), nome = limpo(d.nome, 24);
      if (nome.length < 2) throw new Recusa('Escolha um nome com pelo menos 2 letras.');  
      await livro.nomeia(id, nome, avatarDe(d.avatar));
      return json({ google: cliente, eu: eus(await livro.quem(marca, agora)) });
    }
    if (rota === 'eu' && metodo === 'DELETE') { await livro.apagaPessoa(precisa().id); return json({ ok: true }, 200, { 'Set-Cookie': assa('', 0) }); }
    if (rota === 'favoritas' && metodo === 'PUT') { await livro.guarda(precisa().id, lista((await corpo(pedido)).favoritas)); return json({ ok: true }); }
    if (rota === 'relatos' && metodo === 'POST') { await livro.conta(precisa().id, confereRelato(await corpo(pedido), praias, agora), agora); return json({ ok: true }, 201); }
    const m = rota.match(/^relatos\/(\d{1,12})(?:\/(valeu|denuncia))?$/);
    if (m && metodo === 'DELETE' && !m[2]) { await livro.apaga(precisa(), +m[1]); return json({ ok: true }); }
    if (m && metodo === 'POST' && m[2]) { await livro.marca(m[2] === 'valeu' ? 'valeus' : 'denuncias', precisa(), +m[1]); return json({ ok: true }); }
    throw new Recusa('Esse endereço não existe.', 404);
  } catch (e) {
    // uma Recusa que atravessa o Durable Object chega como erro comum, com o código no texto
    const r = e instanceof Recusa ? e : /^Recusa (\d{3}): (.+)$/s.exec(e?.message || '');
    if (r instanceof Recusa) return json({ erro: r.message }, r.codigo);
    if (r) return json({ erro: r[2] }, +r[1]);
    console.error(e); return json({ erro: 'Deu ruim por aqui. Tente de novo daqui a pouco.' }, 500);
  }
}
