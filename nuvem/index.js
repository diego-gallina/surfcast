// O site inteiro no Cloudflare: os arquivos de site/ saem direto, e só /api passa por aqui.
import { DurableObject } from 'cloudflare:workers';
import { Mare, rodada } from './mare.js';
import configuracao from '../dados/praias.json';
import { atende } from './api.js';
import { Livro, Recusa } from './livro.js';

const PRAIAS = new Set(configuracao.praias.map(p => p.id));
const leva = f => { try { return f(); } catch (e) { if (e instanceof Recusa) throw Error(`Recusa ${e.codigo}: ${e.message}`); throw e; } };

export class Caderno extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.livro = new Livro(ctx.storage.sql); this.mare = new Mare(this.livro,ctx.storage); }
  async publica() { return (await this.mare.chaves()).publica; }
  async ajuste(...a) {
    try { return await this.mare.ajuste(...a); } catch(e) { return leva(()=>{ throw e; }); }
  }
  agenda(r) { return this.mare.prepara(r); }
  alarm() { return this.mare.dispara(); }
  diario(id) { return this.livro.diario(id); }
  acerto() { return this.livro.acerto(); }
  entra(...a) { return leva(() => this.livro.entra(...a)); }
  quem(...a) { return this.livro.quem(...a); }
  sai(...a) { this.livro.sai(...a); }
  foto(chave) { return this.livro.foto(chave); }
  nomeia(...a) { this.livro.nomeia(...a); }
  guarda(...a) { this.livro.guarda(...a); }
  apagaPessoa(...a) { this.livro.apagaPessoa(...a); }
  conta(...a) { leva(() => this.livro.conta(...a)); }
  relatos(...a) { return this.livro.relatos(...a); }
  apaga(...a) { leva(() => this.livro.apaga(...a)); }
  marca(...a) { leva(() => this.livro.marca(...a)); }
}

export default {
  async scheduled(event, env) {
    const res = await env.ASSETS.fetch(new Request('https://surf.dgo.fi/dados/previsao.json'));
    if (!res.ok) throw Error('Previsão indisponível');
    const r = rodada(await res.json(), event.scheduledTime);
    if (r) await env.CADERNO.getByName('surf').agenda(r);
  },
  fetch(pedido, env) {
    if (!new URL(pedido.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(pedido);
    const redes={facebook:{id:env.FACEBOOK_APP_ID,segredo:env.FACEBOOK_APP_SECRET},x:{id:env.X_CLIENT_ID,segredo:env.X_CLIENT_SECRET}};
    return atende(pedido, { redes, livro: env.CADERNO.getByName('surf'), praias: PRAIAS, cliente: env.GOOGLE_CLIENT_ID, admin: env.ADMIN_EMAIL_SHA256 || null, google: env.CHAVES_DE_TESTE ? { chaves: env.CHAVES_DE_TESTE } : {} });
  },
};
