// Conta com Google, praias guardadas e relatos de quem caiu no mar.
// Sem o servidor (no GitHub Pages, por exemplo), as praias ficam só neste aparelho e o relato vai pelo GitHub.
import { $, botao, classe, el, guarda, icone, lembra, n1, poe, rotulo, rumo, tamanho } from './pecas.js';

const TAMANHOS = ['Lisa', 'Canela', 'Joelho', 'Cintura', 'Peito', 'Ombro', 'Cabeça', 'Acima da cabeça'];
const AGUAS = ['Lisinha', 'Boa', 'Meio mexida', 'Toda mexida'];

export function ligaConta({ praias, agora, previsto, repo, aoMudar }) {
  let servidor = false, google = '', eu = null, relatos = [], praia = null, locais = [];
  try { locais = JSON.parse(lembra('praias') || '[]').filter(id => praias.some(p => p.id === id)); } catch { /* lista estragada: começa vazia */ }
  const nome = id => praias.find(p => p.id === id)?.nome || id;

  async function api(metodo, caminho, corpo) {
    const r = await fetch(`api/${caminho}`, { method: metodo, headers: corpo ? { 'Content-Type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined, credentials: 'same-origin' });
    if (!(r.headers.get('content-type') || '').includes('json')) throw Error('sem servidor');
    const d = await r.json(); if (!r.ok) throw Object.assign(Error(d.erro || 'Não deu certo. Tente de novo.'), { dito: true }); return d;
  }

  // ---- praias guardadas
  const favoritas = () => locais;
  function guardaFavoritas(l, manda = true) { locais = l; guarda('praias', JSON.stringify(l)); if (manda && eu) api('PUT', 'favoritas', { favoritas: l }).catch(console.error); aoMudar(); }
  const favorita = id => guardaFavoritas(locais.includes(id) ? locais.filter(x => x !== id) : [...locais, id].slice(-40));

  // ---- janelas
  const caixa = $('caixa');
  function abre(titulo, ...filhos) { poe(caixa, botao({ class: 'fecha', 'aria-label': 'Fechar' }, () => caixa.close(), '×'), el('h2', {}, titulo), ...filhos); if (!caixa.open) caixa.showModal(); }
  caixa.onclick = e => { if (e.target === caixa) caixa.close(); };
  const falha = e => { const a = caixa.querySelector('.erro') || el('p', { class: 'erro', role: 'alert' }); a.textContent = e.dito ? e.message : 'Não deu certo. Confira a conexão e tente de novo.'; caixa.append(a); if (!e.dito) console.error(e); };

  const carregaGoogle = () => carregaGoogle.feito ||= new Promise((ok, erro) => { const s = el('script', { src: 'https://accounts.google.com/gsi/client', async: '' }); s.onload = ok; s.onerror = () => { carregaGoogle.feito = null; erro(Error('google')); }; document.head.append(s); });
  async function entra(depois) {
    const lugar = el('div', {}, el('p', {}, 'Abrindo o Google…'));
    abre('Entrar', el('p', {}, 'Pra contar como tava o mar, dar um valeu e levar suas praias pra qualquer aparelho. É de graça.'), el('p', {}, 'Do Google fica só o primeiro nome, que você pode trocar. E-mail e foto não são guardados. ', el('a', { href: 'privacidade.html' }, 'Privacidade')), el('div', { class: 'linha-botoes' }, lugar));
    try {
      await carregaGoogle();
      window.google.accounts.id.initialize({ client_id: google, callback: async r => { try { recebe(await api('POST', 'entrar', { credencial: r.credential, favoritas: locais })); caixa.close(); await atualiza(); depois?.(); } catch (e) { falha(e); } } });
      lugar.replaceChildren(); window.google.accounts.id.renderButton(lugar, { theme: document.documentElement.dataset.theme === 'dark' ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: 'pt-BR', width: 280 });
    } catch (e) { lugar.replaceChildren(); falha(Object.assign(e, { dito: true, message: 'O Google não abriu. Pode ser um bloqueador do navegador.' })); }
  }
  function minhaConta() {
    const campo = el('input', { value: eu.nome, maxlength: 24, autocomplete: 'nickname' });
    const ficha = el('form', { class: 'ficha' }, el('label', {}, 'Como você quer aparecer', campo), el('div', { class: 'linha-botoes' }, el('button', { class: 'botao' }, 'Salvar'), botao({ class: 'simples' }, async () => { try { await api('POST', 'sair'); eu = null; caixa.close(); topo(); atualiza(); } catch (e) { falha(e); } }, 'Sair')));
    ficha.onsubmit = async e => { e.preventDefault(); try { recebe(await api('PUT', 'eu', { nome: campo.value })); caixa.close(); atualiza(); } catch (x) { falha(x); } };
    abre(`Fala, ${eu.nome}`, el('p', {}, `${locais.length} ${locais.length === 1 ? 'praia guardada' : 'praias guardadas'}. ${eu.relatos} ${eu.relatos === 1 ? 'relato' : 'relatos'} do mar.`), ficha,
      el('p', {}, botao({ class: 'simples' }, async ev => { const b = ev.currentTarget; if (!b.dataset.certeza) { b.dataset.certeza = 1; b.textContent = 'Apagar mesmo? Some tudo'; return; } try { await api('DELETE', 'eu'); eu = null; caixa.close(); topo(); atualiza(); } catch (e) { falha(e); } }, 'Apagar minha conta')));
  }

  function recebe(d) { google = d.google || ''; eu = d.eu || null; if (eu) { const l = [...new Set([...eu.favoritas, ...locais])].filter(id => praias.some(p => p.id === id)); guardaFavoritas(l, l.length !== eu.favoritas.length); } topo(); }
  function topo() { const b = $('conta'); b.hidden = !(servidor && google); poe(b, eu ? eu.nome : 'Entrar'); b.onclick = () => eu ? minhaConta() : entra(); }

  // ---- relatos
  const quando = r => { const h = agora(), d = Math.round((Date.parse(h.data) - Date.parse(r.data)) / 864e5); return `${d === 0 ? 'hoje' : d === 1 ? 'ontem' : r.data.slice(8) + '/' + r.data.slice(5, 7)}, ${r.hora}h`; };
  function mostra() {
    const l = [...relatos].sort((a, b) => (b.praia === praia) - (a.praia === praia) || b.id - a.id).slice(0, 12);
    $('ajuda-comunidade').textContent = servidor ? 'Relato de quem entrou na água. É o que mais ajuda a acertar a previsão da sua praia.' : 'Caiu no mar? Conte como tava. É o que mais ajuda a acertar a previsão da sua praia.';
    const acao = f => async function faz() { if (!eu) return entra(faz); try { await f(); await atualiza(); } catch (e) { abre('Opa'); falha(e); } };
    poe($('relatos'), ...l.map(r => el('article', { class: 'relato' }, el('i', { 'aria-hidden': 'true' }, r.nome[0].toUpperCase()), el('b', {}, `${r.nome} em ${nome(r.praia)} `, el('small', {}, quando(r))), el('em', { class: `n${classe(r.nota)}`, title: `nota de ${r.nome}: ${rotulo(r.nota).toLowerCase()}` }, n1(r.nota).replace(',0', '')),
      el('p', {}, `Série: ${r.tamanho.toLowerCase()}. Água: ${r.agua.toLowerCase()}.${r.texto ? ` ${r.texto}` : ''}`), r.previsto ? el('p', {}, `A previsão dava ${n1(r.previsto.nota)}: ${tamanho(r.previsto.hb)}, ${rumo(r.previsto.dir)} ${Math.round(r.previsto.tp)} s, vento ${rumo(r.previsto.vdir)} ${r.previsto.kmh} km/h.`) : null,
      el('div', {}, botao({ class: 'simples', 'aria-pressed': r.dei }, acao(() => api('POST', `relatos/${r.id}/valeu`)), icone('valeu', r.dei), r.valeu ? `Valeu ${r.valeu}` : 'Valeu'),
        r.meu || eu?.dono ? botao({ class: 'simples' }, acao(() => api('DELETE', `relatos/${r.id}`)), 'Apagar') : botao({ class: 'simples' }, acao(async () => { await api('POST', `relatos/${r.id}/denuncia`); abre('Valeu pelo toque', el('p', {}, 'O relato vai ser revisto.')); }), 'Denunciar')))),
      servidor && !l.length ? el('p', { class: 'ajuda' }, 'Ninguém contou nada ainda. Caiu hoje? Abre a fila.') : null);
  }
  async function atualiza() { if (!servidor) return mostra(); try { relatos = (await api('GET', 'relatos')).relatos; } catch (e) { console.error(e); } mostra(); }

  function conta() {
    const a = agora(), semLogin = !(servidor && google);
    if (semLogin) { const p = praias.find(x => x.id === praia), v = previsto(praia, a.data, a.hora); window.open(`${repo}?${new URLSearchParams({ template: 'sessao.yml', title: `${p.nome}, ${a.data}`, praia: `${p.nome}, ${p.cidade}`, quando: `${a.data}, ${a.hora}h`, previsto: v ? `nota ${n1(v.nota)}, ${tamanho(v.hb)}, ${rumo(v.dir)} ${n1(v.tp)} s, vento ${rumo(v.vdir)} ${v.kmh} km/h` : '' })}`, '_blank', 'noopener'); return; }
    if (!eu) return entra(conta);
    const op = (l, v) => l.map(x => { const [k, t] = Array.isArray(x) ? x : [x, x]; const o = el('option', { value: k }, t); if (String(k) === String(v)) o.selected = true; return o; });
    const onde = el('select', {}, ...op(praias.map(p => [p.id, `${p.nome}, ${p.cidade.split(', ').at(-1)}`]), praia)), limite = new Date(Date.parse(a.data) - 6 * 864e5).toISOString().slice(0, 10);
    const dia = el('input', { type: 'date', value: a.data, max: a.data, min: limite, required: '' }), hora = el('select', {}, ...op(Array.from({ length: 14 }, (_, k) => [k + 5, `${k + 5}h`]), Math.min(18, Math.max(5, a.hora - 1))));
    const tam = el('select', {}, ...op(TAMANHOS, 'Joelho')), agua = el('select', {}, ...op(AGUAS, 'Boa')), nota = el('input', { type: 'range', min: 0, max: 10, step: .5, value: 5 }), diz = el('small', {}), texto = el('textarea', { rows: 3, maxlength: 280, placeholder: 'Banco, corrente, crowd, onde tava quebrando…' });
    const pinta = () => { diz.textContent = `${n1(+nota.value).replace(',0', '')}, ${rotulo(+nota.value).toLowerCase()}`; }; nota.oninput = pinta; pinta();
    const ficha = el('form', { class: 'ficha' }, el('label', {}, 'Praia', onde), el('div', { class: 'lado' }, el('label', {}, 'Dia', dia), el('label', {}, 'Hora', hora)), el('div', { class: 'lado' }, el('label', {}, 'Tamanho das séries', tam), el('label', {}, 'Água', agua)), el('label', {}, 'Sua nota ', diz, nota), el('label', {}, 'Conta mais, se quiser', texto),
      el('small', {}, 'Aparece pra todo mundo com o nome que você escolheu, e entra na conferência da previsão.'), el('button', { class: 'botao' }, 'Contar'));
    ficha.onsubmit = async e => { e.preventDefault(); const b = ficha.querySelector('.botao'); b.disabled = true; try { await api('POST', 'relatos', { praia: onde.value, data: dia.value, hora: +hora.value, tamanho: tam.value, agua: agua.value, nota: +nota.value, texto: texto.value, previsto: previsto(onde.value, dia.value, +hora.value) }); eu.relatos++; caixa.close(); await atualiza(); $('comunidade').scrollIntoView(); } catch (x) { falha(x); b.disabled = false; } };
    abre('Como tava o mar?', ficha);
  }
  $('contar').onclick = conta;

  (async () => { try { const d = await api('GET', 'eu'); servidor = true; recebe(d); } catch { servidor = false; } atualiza(); })();
  return { favoritas, favorita, praia: id => { praia = id; mostra(); } };
}
