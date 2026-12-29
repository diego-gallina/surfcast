import { consulta, datas, mudanca, sugira } from './escolha.js?v=mar11';
import { Mar } from './mar.js';
let Mapa, temMapa;
import { $, ROTULOS, angulo, botao, calmo, classe, corpo, el, guarda, horario, icone, lembra, maiuscula, n1, poe, rapido, relogio, rotulo, rumo, seta, sv, tamanho } from './pecas.js';
import { ligaConta } from './conta.js?v=mar15';
import { mostraModelos } from './modelos.js?v=mar15';

const LADO = { calmo: 'quase parado', terral: 'terral, alisa a onda', 'terral de lado': 'terral meio de lado', lateral: 'de lado', 'maral de lado': 'maral meio de lado', maral: 'maral, bagunça a onda' };
const FAIXA_VENTO = { calmo: 'calmo', terral: 'terral', 'terral de lado': 'terral', lateral: 'de lado', 'maral de lado': 'maral', maral: 'maral' };
const ESTADO = { ES: 'do Espírito Santo', SP: 'da Baixada Santista' };
const REPO = 'https://github.com/diego-gallina/surfcast/issues/new';
const INICIAL = 'guarapari'; // região de quem abre pela primeira vez

let P, PRIMEIRA = 5, ULTIMA = 18, POR_DIA = 14, mapa, marPerto, conta;
const estado = { regiao: null, praia: null, dia: 0, hora: 8 }, detalhe = {};

const agoraLa = () => { const f = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()); return { data: f.slice(0, 10), hora: +f.slice(11, 13) }; };
const acha = id => P.praias.find(p => p.id === id);
const praia = () => acha(estado.praia);
const regiao = (id = estado.regiao) => P.regioes.find(g => g.id === id);
const daRegiao = (id = estado.regiao) => P.praias.filter(p => p.regiao === id);
const mare = (p = praia()) => P.mares[p.mare_de];
const idx = (h = estado.hora, d = estado.dia) => POR_DIA * d + h - PRIMEIRA;
const quando = d => { const k = d - P.hoje; return k === 0 ? 'Hoje' : k === 1 ? 'Amanhã' : maiuscula(P.dias[d].semana); };
const dias = () => P.dias.map((D, d) => [D, d]).filter(([, d]) => d >= P.hoje);

function cores() {
  const c = getComputedStyle(document.documentElement), v = n => c.getPropertyValue(`--${n}`).trim(), rgb = x => { const h = x.length === 4 ? x.replace(/[0-9a-f]/gi, '$&$&') : x; return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
  const escuro = document.documentElement.dataset.theme === 'dark', css = Object.fromEntries(['terra', 'areia', 'beira', 'mata', 'cidade', 'rua', 'rodovia', 'nome'].map(n => [n, v(n)]));
  Object.assign(css, { raso: v('mar-raso'), fundo: v('mar-fundo') });
  return { css, gl: { raso: rgb(css.raso), meio: rgb(v('mar-meio')), fundo: rgb(css.fundo), abismo: rgb(v('mar-abismo')), espuma: escuro ? [.72, .89, .96] : [1, 1, 1], flecha: rgb(v('swell')) } };
}

// Os trens que valem a pena desenhar: os que mais chegam à praia, sem a vaga curta.
function trensDaHora(p, i) {
  const t = P.nos[p.no].trens.map((s, j) => s[i] && { h: s[i][0], tp: s[i][1], dir: s[i][2], hb: p.chega[j][i] || 0, vaga: j === 2 }).filter(Boolean);
  const bons = t.filter(x => x.hb > .1).sort((a, b) => b.hb - a.hb);
  return bons.length ? bons : t.sort((a, b) => b.h - a.h).slice(0, 1);
}

// ---- mapa

function montaMapa(base, regioes) {
  if (!temMapa()) { document.querySelector('.mapa').classList.add('sem'); return; }
  const espaco = () => innerWidth >= 900 ? { top: 92, bottom: 46, left: 90, right: document.querySelector('.fala').offsetWidth + 150 } : { top: 86, bottom: 86, left: 78, right: 78 };
  mapa = new Mapa($('mapa'), { base, regioes, praias: P.praias, cores: cores(), espaco, aoTocar: id => muda({ praia: id }) });
  poe(document.querySelector('.ir'), ...Object.keys(P.estados).map(uf => botao({ 'data-uf': uf, 'aria-label': `Ver o litoral ${ESTADO[uf]}` }, () => {
    const pontos = P.praias.filter(p => regiao(p.regiao).uf === uf);
    if (regiao().uf !== uf) muda({ praia: P.estados[uf][estado.dia]?.melhor || pontos[0].id });
    mapa.voa(pontos, { maxZoom: 9.5 });
  }, uf)));
  const chao = foto => { mapa.camada(foto); poe(document.querySelector('.chao'), ...[['Mapa', false], ['Satélite', true]].map(([n, f]) => botao({ 'data-k': n, 'aria-pressed': f === foto }, () => chao(f), n))); };
  chao(false);
  poe($('chave'), seta(-45), 'pra onde a onda vai');
}

function ondula() {
  const i = idx(), t = {};
  for (const g of P.regioes) t[g.id] = trensDaHora(g.id === estado.regiao ? praia() : acha(g.dias[estado.dia].melhor) || daRegiao(g.id)[0], i);
  t[`praia:${estado.praia}`] = t[estado.regiao];
  mapa?.ondula(t, estado.dia, estado.hora);
}

function pinos() {
  mapa?.notas(Object.fromEntries(P.praias.map(p => { const v = p.nota[idx()]; return [p.id, { valor: v, nota: v == null ? '–' : n1(v), classe: v == null ? '' : `n${classe(v)}`, rotulo: `${p.nome}, ${estado.hora}h: ${v == null ? 'sem nota' : `nota ${n1(v)}, ${rotulo(v).toLowerCase()}`}` }]; })), estado.praia);
}

// ---- topo

const filtros = ['tipo-onda', 'nivel', 'prancha', 'onde'];
function preparaFiltros() {
  for (const id of filtros) {
    const campo = $(id), salvo = lembra(id);
    if (salvo && [...campo.options].some(o => o.value === salvo)) campo.value = salvo;
    campo.onchange = () => { guarda(id, campo.value); sugere(); };
  }
  $('limpa-perfil').onclick = () => {
    for (const id of filtros) { $(id).selectedIndex = 0; guarda(id, $(id).value); }
    sugere();
  };
}

function sugere() {
  if (!estado.regiao) return;
  const [tipo, nivel, prancha, onde] = filtros.map(id => $(id).value);
  const dicas = {
    inicio:'Até a cintura e vento até 15 km/h.', meio:'Até o ombro.', avancado:'Sem limite de tamanho.'
  };
  const porte = { long:'até a cintura', fun:'do joelho ao peito', curta:'da cintura pra cima' };
  $('onde').options[0].textContent = regiao().uf === 'SP' ? 'Baixada' : 'Todo o ES';
  $('criterios').textContent = [dicas[nivel], porte[prancha] && 'Com notas próximas, sua prancha dá preferência a ondas '+porte[prancha]+'.',
    onde === 'minhas' && 'Só as guardadas daqui.', 'Filtros salvos neste navegador. Confira o mar antes de entrar.'].filter(Boolean).join(' ');
  const ativo = filtros.some(id => $(id).selectedIndex > 0);
  $('preferencias').querySelector('summary').textContent = ativo ? 'Ajustar meus filtros' : 'Ajustar pro meu surfe';
  const alvo = $('sugere');
  if (!ativo) return poe(alvo);
  const r = sugira(P, estado.dia, regiao(), {tipo, nivel, prancha, onde}, conta.favoritas(), agoraLa().hora);
  if (r.aviso) return poe(alvo, r.aviso);
  poe(alvo, botao({class:'simples'}, () => { muda({praia:r.p.id,hora:r.h}); mapa?.voa(daRegiao()); sobe(); },
    r.p.nome+' · '+quando(estado.dia).toLowerCase()+', '+r.h+'h · '+tamanho(r.hb)+' · '+r.vento+' km/h · '+n1(r.nota)+'/10'));
}

const vistas = new Map();
function comparaJanela() {
  const p = praia(), data = P.dias[estado.dia].data, alvo = $('mudanca');
  const chave = 'janela-'+p.id+'-'+data;
  const agora = consulta(p.id, data, P.gerado_em, p.dias[estado.dia]);
  if (!agora) { alvo.hidden = true; return; }
  if (vistas.get(chave)?.gerado !== agora.gerado) {
    let anteriores = [];
    try { anteriores = JSON.parse(lembra('janelas') || '[]').filter(x => x?.data >= P.dias[P.hoje].data); } catch { /* sem histórico */ }
    const anterior = anteriores.find(x => x.praia === p.id && x.data === data);
    vistas.set(chave, { gerado:agora.gerado, texto:mudanca(anterior, agora) });
    if (!anterior || !(Date.parse(anterior.gerado) >= Date.parse(agora.gerado))) {
      guarda('janelas', JSON.stringify([agora, ...anteriores.filter(x => x !== anterior)].slice(0,60)));
    }
  }
  const texto = vistas.get(chave).texto;
  alvo.hidden = !texto;
  alvo.textContent = texto ? 'Desde a última consulta · '+texto : '';
}

function escolhas() {
  sugere();
  const sp = regiao().uf === 'SP', grupo = $('grupo');
  grupo.href = sp ? grupo.dataset.sp : grupo.dataset.es;
  grupo.textContent = sp ? 'Entrar no grupo · Santos e Baixada' : 'Entrar no grupo · Espírito Santo';
  poe($('regioes'), ...P.regioes.map(g => { const m = acha(g.dias[estado.dia].melhor)?.dias[estado.dia]; return botao({ 'data-k': g.id, 'aria-pressed': g.id === estado.regiao }, () => { muda({ regiao: g.id }); mapa?.voa(daRegiao(g.id)); }, m ? el('i', { class: `n${classe(m.nota)}`, title: `melhor nota ${quando(estado.dia).toLowerCase()}` }, n1(m.nota)) : null, g.nome); }));
  const n = $('regioes'), b = n.querySelector('[aria-pressed="true"]');
  if (n.dataset.em !== estado.regiao) { n.dataset.em = estado.regiao; n.scrollTo({ left: b.offsetLeft - (n.clientWidth - b.offsetWidth) / 2 }); }
  for (const x of document.querySelectorAll('.ir button')) x.setAttribute('aria-pressed', x.dataset.uf === regiao().uf);
  poe($('destaque'), ...Object.entries(P.estados).map(([uf, ds]) => {
    const p = acha(ds[estado.dia].melhor), j = p?.dias[estado.dia], q = quando(estado.dia).toLowerCase();
    if (!j) return el('p', {}, `Sem previsão ${ESTADO[uf]} pra ${q}.`);
    return botao({ 'data-k': uf }, () => { muda({ praia: p.id, hora: j.pico }); mapa?.voa(daRegiao()); }, el('span', {}, `Melhor ${ESTADO[uf]}, ${q}`), el('strong', {}, p.nome), el('i', { class: `n${classe(j.nota)}` }, n1(j.nota)), el('small', {}, `${maiuscula(rapido(j))}, ${tamanho(j.hb)}`));
  }));
}

function fala() {
  const p = praia(), D = regiao().dias[estado.dia], j = p.dias[estado.dia], q = quando(estado.dia);
  const t = !j ? `${q} ainda sem previsão em ${p.nome}` : D.melhor === p.id ? D.manchete.replace('{quando}', q) : `${p.nome} ${q.toLowerCase()}: ${j.rotulo.toLowerCase()}, ${rapido(j)}`, k = t.indexOf(p.nome);
  $('manchete').replaceChildren(...(k < 0 ? [t] : [t.slice(0, k), el('span', {}, p.nome), t.slice(k + p.nome.length)]));
  $('frase').textContent = j ? `Melhor janela · ${j.texto}` : '';
  const i = idx(), nota = p.nota[i];
  $('agora').textContent = nota == null ? `${estado.hora}h · Sem nota` :
    `${estado.hora}h · ${n1(nota)}/10 · ${tamanho(p.hb[i])} · vento ${p.kmh[i] ?? '–'} km/h`;
  const atalhos = $('atalhos');
  poe(atalhos, ...['Hoje', 'Amanhã'].map((nome, delta) => {
    const dia = P.hoje + delta;
    if (!P.dias[dia]) return null;
    return botao({ 'data-k': nome, 'aria-pressed': estado.dia === dia },
      () => muda({ dia, hora: p.dias[dia]?.pico ?? PRIMEIRA }), nome);
  }), p.camera ? el('a', { href: '#camera' }, 'Câmera') : null,
  botao({ 'data-k': 'manda' }, manda, 'Mandar'));
  $('hora').value = estado.hora; $('hora-txt').textContent = `${estado.hora}h`; $('hora').setAttribute('aria-valuetext', `${estado.hora} horas`);
  const partes = []; // trilho pintado com a nota de cada hora
  for (let k = 0; k < POR_DIA; k++) { const n = p.nota[idx(PRIMEIRA + k)], c = n == null ? 'var(--linha)' : `var(--n${classe(n)})`; partes.push(`${c} ${100 * k / POR_DIA}% ${100 * (k + 1) / POR_DIA}%`); }
  $('hora').style.setProperty('--trilho', `linear-gradient(to right, ${partes.join(', ')})`);
}

// De onde vem a onda, pra onde ela vai e de que lado sopra o vento, com a praia no meio.
const bate = a => a < 22 ? 'bate de frente na praia' : a < 50 ? 'entra meio de lado' : a < 85 ? 'entra bem de lado' : 'passa quase sem entrar';
function bussola() {
  const p = praia(), i = idx(), t = trensDaHora(p, i)[0], tipo = p.vento[i] == null ? null : P.ventos[p.vento[i]], C = 54, R = 42;
  const pt = (g, r, lado = 0) => { const a = (g - 90) * Math.PI / 180; return [C + r * Math.cos(a) - lado * Math.sin(a), C + r * Math.sin(a) + lado * Math.cos(a)].map(v => v.toFixed(1)).join(' '); };
  const flecha = (g, de, ate, lado, cor) => { const d = `M${pt(g, de, lado)}L${pt(g, ate, lado)}M${pt(g, ate + 9, lado - 7)}L${pt(g, ate, lado)}L${pt(g, ate + 9, lado + 7)}`; return [['var(--cartao)', 9], [cor, 4.5]].map(([s, w]) => sv('path', { d, fill: 'none', stroke: s, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); };
  const juntas = t && tipo && angulo(t.dir, p.vdir[i]) < 32 ? 8 : 0;
  poe($('bussola'), sv('svg', { viewBox: '0 0 108 108', role: 'img', 'aria-label': `${p.nome} olha pra ${rumo(p.olha)}.${t ? ` Ondulação de ${rumo(t.dir)}.` : ''}${tipo ? ` Vento ${rumo(p.vdir[i])}.` : ''}` },
    sv('circle', { cx: C, cy: C, r: R, fill: 'var(--mar-meio)' }), sv('path', { d: `M${pt(p.olha + 90, R)}A${R} ${R} 0 0 1 ${pt(p.olha - 90, R)}Z`, fill: 'var(--terra)' }),
    sv('path', { d: `M${pt(p.olha + 90, R)}L${pt(p.olha - 90, R)}`, stroke: 'var(--areia)', 'stroke-width': 5 }), sv('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: 'var(--linha)', 'stroke-width': 1.5 }),
    sv('text', { x: C, y: 9, 'text-anchor': 'middle' }, 'N'), ...(t ? flecha(t.dir, R + 5, 5, juntas, 'var(--swell)') : []), ...(tipo ? flecha(p.vdir[i], R + 8, 16, -juntas, 'var(--vento)') : [])));
  const l = [];
  if (t) l.push(el('li', {}, seta(t.dir + 180, 'var(--swell)'), el('b', {}, `Ondulação de ${rumo(t.dir)}, ${Math.round(t.tp)} s`), el('span', {}, `Vai pra ${rumo((t.dir + 180) % 360)} e ${bate(angulo(t.dir, p.olha))}`)));
  if (tipo) l.push(el('li', {}, seta(p.vdir[i] + 180, 'var(--vento)'), el('b', {}, `Vento ${rumo(p.vdir[i])}, ${p.kmh[i]} km/h`), el('span', {}, maiuscula(LADO[tipo]))));
  $('sinais').replaceChildren(...l);
}

// ---- as tabelas da semana

const cabecalho = () => el('thead', {}, el('tr', {}, el('td'), ...dias().map(([D, d]) => el('th', { scope: 'col' }, d === P.hoje ? 'hoje' : D.semana.slice(0, 3), el('span', {}, String(+D.data.slice(8)))))));

function celula(p, d, chave, extra, abre) {
  const j = p?.dias[d];
  if (!j) return el('td', {}, '–');
  return el('td', {}, botao({ 'data-k': chave, class: `n${classe(j.nota)}`, 'aria-pressed': p.id === estado.praia && d === estado.dia, 'aria-label': `${p.nome}, ${quando(d).toLowerCase()}, dia ${+P.dias[d].data.slice(8)}: nota ${n1(j.nota)}, ${j.rotulo.toLowerCase()}, ${horario(j)}` }, () => abre({ praia: p.id, dia: d, hora: j.pico }), n1(j.nota), extra ? el('small', {}, extra) : null));
}
const olhaNoMapa = novo => { muda(novo); if (mapa && !mapa.aVista(praia())) mapa.voa(daRegiao()); };
const sobe = () => $('topo').scrollIntoView({ behavior: calmo() ? 'auto' : 'smooth' });

function semana() {
  const g = regiao(), juntos = []; // dias seguidos com a mesma confiança viram um trecho só
  for (const [, d] of dias()) { const c = g.dias[d].confianca; if (juntos.at(-1)?.[0] === c) juntos.at(-1)[1]++; else juntos.push([c, 1]); }
  $('t-semana').textContent = `A semana ${g.em}`;
  $('ajuda').textContent = `Nota da melhor janela de cada dia, de 0 a 10. Toque numa nota pra abrir.${g.uf === 'SP' ? ' Em SP ela é estimativa: a régua foi feita pro mar do Espírito Santo.' : ''}`;
  poe($('semana'), cabecalho(),
    el('tbody', {}, ...daRegiao().map(p => el('tr', {}, el('th', { scope: 'row' }, p.nome, p.camera ? el('span', { class: 'tem', title: 'tem câmera' }, icone('camera'), el('span', { class: 'so-leitor' }, ', tem câmera')) : null), ...dias().map(([, d]) => celula(p, d, `${p.id}-${d}`, null, olhaNoMapa))))),
    el('tfoot', {}, el('tr', {}, el('th', { scope: 'row' }, 'Confiança'), ...juntos.map(([c, n]) => el('td', { colspan: n }, el('span', {}, c))))));
  poe($('litoral'), cabecalho(), el('tbody', {}, ...P.regioes.map(r => el('tr', {}, el('th', { scope: 'row' }, r.nome),
    ...dias().map(([, d]) => { const p = acha(r.dias[d].melhor); return celula(p, d, `${r.id}-${d}`, p?.nome, n => { olhaNoMapa(n); sobe(); }); })))));
}

const legenda = () => $('legenda').replaceChildren(...ROTULOS.map(([l, r], k) => el('li', {}, el('i', { class: `n${k}` }), `${r} (${k === 0 ? 'até 2' : k === 5 ? '9 ou mais' : `${String(ROTULOS[k - 1][0]).replace('.', ',')} a ${String(l).replace('.', ',')}`})`)));

function minhas() {
  const l = conta.favoritas().map(acha).filter(Boolean);
  $('minhas').hidden = !l.length;
  poe($('favoritas'), ...l.map(p => { const j = p.dias[estado.dia]; return botao({ class: 'cartao', 'data-k': p.id }, () => { muda({ praia: p.id, hora: j?.pico }); mapa?.voa(daRegiao()); sobe(); }, el('strong', {}, p.nome), j ? el('i', { class: `n${classe(j.nota)}` }, n1(j.nota)) : null, el('small', {}, j ? `${quando(estado.dia)}, ${rapido(j)}, ${tamanho(j.hb)}` : 'Sem previsão')); }));
}

// ---- a praia escolhida

function cabeca() {
  const p = praia(), j = p.dias[estado.dia], D = P.dias[estado.dia], S = regiao().dias[estado.dia], tem = conta.favoritas().includes(p.id);
  $('t-praia').textContent = `${p.nome}, ${quando(estado.dia).toLowerCase()} ${+D.data.slice(8)}`;
  const reserva = $('reserva-praia');
  reserva.hidden = !p.fonte_ondas;
  reserva.textContent = p.fonte_ondas ? `Neste pico, o modelo reserva (${p.fonte_ondas}) traz menos detalhe perto da areia.` : '';
  $('resumo').textContent = `${p.cidade}. ${j ? `Melhor janela: ${rapido(j)}, nota ${n1(j.nota)} (${j.rotulo.toLowerCase()}). ${j.vento_dia} Sol das ${relogio(S.nasce)} às ${relogio(S.poe)}${D.sizigia ? `, lua ${D.fase}: a maré varia mais` : ''}.` : 'Sem previsão pra esse dia.'}`;
  poe($('acoes'), botao({ class: 'simples', 'data-k': 'favorita', 'aria-pressed': tem }, () => conta.favorita(p.id), icone('estrela', tem), tem ? 'Minha praia' : 'Guardar'),
    mapa ? botao({ class: 'simples', 'data-k': 'perto' }, () => { mapa.aproxima(p); sobe(); }, icone('mapa'), 'Ver de perto no mapa') : null,
    botao({ class: 'simples', 'data-k': 'manda' }, manda, icone('manda'), 'Mandar pra galera'));
}
async function manda(ev) {
  const b = ev.currentTarget, u = new URL(location.href); u.hash = estado.praia;
  u.searchParams.set('dia', P.dias[estado.dia].data);
  const dados = { title: 'Dá Pra Cair', text: [$('manchete').textContent, $('agora').textContent].join('\n'), url: u.href };
  try { if (navigator.share) await navigator.share(dados); else { await navigator.clipboard.writeText(`${dados.text}\n${dados.url}`); b.lastChild.textContent = 'Link copiado'; setTimeout(() => { if (b.isConnected) b.lastChild.textContent = b.closest('#atalhos') ? 'Mandar' : 'Mandar pra galera'; }, 1800); } } catch { /* a pessoa desistiu */ }
}

const embute = c => c.tipo === 'windy' ? `https://webcams.windy.com/webcams/public/embed/player/${c.id}/day` : `https://www.youtube-nocookie.com/embed/${c.video ? `${c.video}?` : `live_stream?channel=${c.canal}&`}autoplay=1&mute=1&playsinline=1&rel=0`;
const quadro = (p, extra = {}) => el('iframe', { src: embute(p.camera), title: `Câmera em ${p.nome}`, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', referrerpolicy: 'strict-origin-when-cross-origin', ...extra });

// O vídeo só carrega quando alguém pede.
function camera() {
  const p = praia(), c = p.camera, caixa = $('camera');
  if (caixa.dataset.praia === p.id) return;
  caixa.dataset.praia = p.id;
  if (!c) return caixa.replaceChildren();
  if (c.tipo === 'link') return poe(caixa, el('a', { class: 'botao', href: c.url, target: '_blank', rel: 'noopener' }, icone('camera'), `Ver câmera (${c.dono})`, icone('sai')));
  poe(caixa, botao({ class: 'botao', 'data-k': 'abre' }, () => {
    const a = agoraLa(), i = POR_DIA * P.hoje + a.hora - PRIMEIRA, vale = P.dias[P.hoje].data === a.data && a.hora >= PRIMEIRA && a.hora <= ULTIMA && p.nota[i] != null;
    const fecha = botao({ class: 'simples' }, () => { delete caixa.dataset.praia; camera(); caixa.querySelector('button')?.focus(); }, 'Fechar câmera');
    caixa.replaceChildren(el('figure', { class: 'ao-vivo' }, el('div', { class: 'tela' }, quadro(p)),
      el('figcaption', {}, el('span', {}, vale ? `Pra agora, ${a.hora}h, a conta dá onda de ${tamanho(p.hb[i])} e vento ${rumo(p.vdir[i])} de ${p.kmh[i]} km/h. Bate com a imagem? ` : '', `Câmera: ${c.dono}. `, el('a', { href: c.url, target: '_blank', rel: 'noopener' }, 'Se não abrir aqui, veja lá'), '.'), fecha)));
  }, icone('camera'), c.tipo === 'windy' ? 'Ver a câmera de hoje' : 'Ver a câmera ao vivo'));
}

// Todas as câmeras, começando pelas da região aberta. As que não deixam mostrar aqui viram link.
function cameras() {
  const peso = p => p.regiao === estado.regiao ? 0 : regiao(p.regiao).uf === regiao().uf ? 1 : 2, l = P.praias.filter(p => p.camera).sort((a, b) => peso(a) - peso(b)), agora = POR_DIA * P.hoje + Math.min(ULTIMA, Math.max(PRIMEIRA, agoraLa().hora)) - PRIMEIRA;
  poe($('lista-cameras'), ...l.filter(p => p.camera.tipo !== 'link').map(p => {
    const c = p.camera, v = p.nota[agora], pe = el('span', {}, el('b', {}, p.nome), el('small', {}, `Imagem: ${c.dono}`), v == null ? null : el('i', { class: `n${classe(v)}`, title: 'nota agora' }, n1(v)));
    if (c.tipo === 'windy') return el('div', { class: 'cam' }, el('span', {}, quadro(p, { loading: 'lazy' })), pe);
    const tela = el('span', {}, el('em', {}, 'ao vivo'), c.video ? el('img', { src: `https://i.ytimg.com/vi/${c.video}/hqdefault_live.jpg`, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : icone('camera'));
    return botao({ class: 'cam', 'aria-label': `Tocar a câmera de ${p.nome}` }, ev => ev.currentTarget.replaceWith(el('div', { class: 'cam' }, el('span', {}, quadro(p)), pe)), tela, pe);
  }));
  poe($('links-cameras'), ...l.filter(p => p.camera.tipo === 'link').map(p => el('a', { class: 'simples', href: p.camera.url, target: '_blank', rel: 'noopener', title: p.camera.dono }, icone('camera'), p.nome, icone('sai'))));
}

function leitura() {
  const p = praia(), i = idx(), nota = p.nota[i], c = $('leitura');
  mostraModelos($('cruzamento'), p, i, estado.hora, regiao(p.regiao).uf);
  if (nota == null) { c.replaceChildren(el('b', {}, `${estado.hora}h`), 'Falta dado pra essa hora'); return; }
  c.replaceChildren(el('b', {}, `${estado.hora}h: nota ${n1(nota)}, ${rotulo(nota).toLowerCase()}`),
    `${tamanho(p.hb[i])}, série ${corpo(p.hb[i])}. Vento ${rumo(p.vdir[i])}, ${p.kmh[i]} km/h, ${FAIXA_VENTO[P.ventos[p.vento[i]]]}. Maré ${n1(mare().nivel[i])} m, ${mare().enche[i] ? 'enchendo' : 'secando'}.`);
}

function grafico() {
  const alvo = $('grafico'), W = alvo.clientWidth, p = praia(), d = estado.dia, no = P.nos[p.no], j = p.dias[d];
  const horas = Array.from({ length: POR_DIA }, (_, k) => PRIMEIRA + k), e = 30, dirMar = 6, faixa = (W - e - dirMar) / horas.length, cx = h => e + (h - PRIMEIRA + .5) * faixa;
  const hOnda = 158, yOnda = 26, ySwell = yOnda + hOnda + 34, yVento = ySwell + 74, yMare = yVento + 92, hMare = 84, H = yMare + hMare + 34;
  const vals = horas.flatMap(h => [p.hb[idx(h, d)], no.total[idx(h, d)]]).filter(v => v != null), topo = Math.max(1, Math.ceil((Math.max(...vals, 0) + .12) * 2) / 2), y = v => yOnda + hOnda * (1 - v / topo);
  const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': `Onda, ondulação, vento e maré hora a hora em ${p.nome}. Os mesmos números estão na tabela abaixo.` });
  if (j) s.append(sv('rect', { x: cx(j.ini) - faixa / 2, y: yOnda - 4, width: (j.fim - j.ini + 1) * faixa, height: H - yOnda - 18, rx: 8, class: 'janela' }));
  const mira = sv('line', { class: 'mira', y1: yOnda - 4, y2: H - 20 }); s.append(mira);
  s.append(sv('text', { x: 0, y: 13, class: 'titulo' }, 'Onda na praia (barra) e no mar aberto (linha), m'));
  for (let v = 0; v <= topo + .01; v += topo > 3 ? 1 : .5) s.append(sv('line', { x1: e, x2: W, y1: y(v), y2: y(v), class: 'grade' }), sv('text', { x: e - 7, y: y(v) + 4.5, 'text-anchor': 'end' }, v ? n1(v) : '0'));
  const larg = Math.min(24, faixa - 3);
  for (const h of horas) {
    const i = idx(h, d), v = p.hb[i], nota = p.nota[i];
    if (v == null) continue;
    const x = cx(h) - larg / 2, a = Math.max(2, y(0) - y(v)), r = Math.min(4, a);
    s.append(sv('path', { class: `barra-onda${nota == null ? '' : ` b${classe(nota)}`}`, d: `M${x} ${y(0)}v${-(a - r)}q0 ${-r} ${r} ${-r}h${larg - 2 * r}q${r} 0 ${r} ${r}v${a - r}z` }));
  }
  const mar = horas.filter(h => no.total[idx(h, d)] != null);
  if (mar.length) {
    const linha = { points: mar.map(h => `${cx(h).toFixed(1)},${y(no.total[idx(h, d)]).toFixed(1)}`).join(' '), fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
    s.append(sv('polyline', { ...linha, stroke: 'var(--claro)', 'stroke-width': 6 }), sv('polyline', { ...linha, stroke: 'var(--tinta2)', 'stroke-width': 2 }));
    // o nome só entra se couber fora das barras; o título já diz o que é a linha
    const fim = mar.slice(-5), alto = Math.max(...fim.map(h => no.total[idx(h, d)])), livre = Math.max(...fim.map(h => p.hb[idx(h, d)] ?? 0)) < alto - .05;
    if (livre) s.append(sv('text', { x: W - 2, y: y(alto) - 9, 'text-anchor': 'end' }, 'mar aberto'));
  }
  const flecha = (x, yy, graus, cor) => sv('path', { d: 'M0 8V-7M-5 -2L0 -8L5 -2', transform: `translate(${x} ${yy}) rotate(${graus})`, fill: 'none', stroke: cor, 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  // ondulação: a seta aponta pra onde a onda vai
  s.append(sv('text', { x: 0, y: ySwell - 6, class: 'titulo' }, 'Ondulação: pra onde vai e período, s'));
  for (const h of horas) { const i = idx(h, d); if (p.dir[i] != null && p.tpd[i] != null) s.append(flecha(cx(h), ySwell + 14, p.dir[i] + 180, 'var(--swell)'), sv('text', { x: cx(h), y: ySwell + 42, 'text-anchor': 'middle' }, String(Math.round(p.tpd[i])))); }
  // vento
  s.append(sv('text', { x: 0, y: yVento - 6, class: 'titulo' }, 'Vento, km/h'));
  let ini = null, tipo = null;
  const fecha = ate => { if (tipo == null) return; const a = cx(ini) - faixa / 2 + 2, b = cx(ate) + faixa / 2 - 2; s.append(sv('line', { x1: a, x2: b, y1: yVento + 52, y2: yVento + 52, stroke: 'var(--vento)', 'stroke-width': 2, 'stroke-linecap': 'round' })); if (b - a > 7.2 * tipo.length) s.append(sv('text', { x: (a + b) / 2, y: yVento + 68, 'text-anchor': 'middle' }, tipo)); };
  for (const h of horas) {
    const i = idx(h, d), t = p.vento[i] == null ? null : FAIXA_VENTO[P.ventos[p.vento[i]]];
    if (t !== tipo) { fecha(h - 1); ini = h; tipo = t; }
    if (t != null) s.append(flecha(cx(h), yVento + 14, p.vdir[i] + 180, 'var(--vento)'), sv('text', { x: cx(h), y: yVento + 42, 'text-anchor': 'middle' }, String(p.kmh[i])));
  }
  fecha(ULTIMA);
  // maré: entre uma virada e outra a curva é quase um cosseno
  const base = Date.parse(`${P.dias[d].data}T00:00Z`), todos = mare().extremos.map(([hora, altura, alta]) => ({ hora, altura, alta, h: (Date.parse(hora + 'Z') - base) / 36e5 })), ex = todos.filter(x => x.h > -12 && x.h < 36);
  const zs = todos.map(x => x.altura), zMin = Math.min(...zs, 0) - .05, zMax = Math.max(...zs) + .05, ym = z => yMare + 18 + (hMare - 36) * (1 - (z - zMin) / (zMax - zMin));
  const nivel = h => { const k = ex.findIndex(x => x.h > h); if (k < 1) return null; const a = ex[k - 1], b = ex[k]; return (a.altura + b.altura) / 2 + (a.altura - b.altura) / 2 * Math.cos(Math.PI * (h - a.h) / (b.h - a.h)); };
  const pts = []; for (let h = PRIMEIRA - .5; h <= ULTIMA + .5; h += .2) { const z = nivel(h); if (z != null) pts.push(`${cx(h).toFixed(1)},${ym(z).toFixed(1)}`); }
  s.append(sv('text', { x: 0, y: yMare - 4, class: 'titulo' }, 'Maré, m'));
  if (pts.length) s.append(sv('polygon', { points: `${e},${yMare + hMare} ${pts.join(' ')} ${W - dirMar},${yMare + hMare}`, fill: 'var(--mare)', opacity: .18 }), sv('polyline', { points: pts.join(' '), fill: 'none', stroke: 'var(--mare)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
  for (const x of ex) if (x.h >= PRIMEIRA - .5 && x.h <= ULTIMA + .5) {
    const X = cx(x.h), a = X < e + 42 ? 'start' : X > W - 46 ? 'end' : 'middle', rot = `${relogio(x.hora.slice(11))}, ${n1(x.altura)} m`;
    s.append(sv('circle', { cx: X, cy: ym(x.altura), r: 4.5, fill: 'var(--mare)', stroke: 'var(--claro)', 'stroke-width': 2 }), sv('text', { x: a === 'start' ? Math.max(X - 6, e) : a === 'end' ? Math.min(X + 6, W) : X, y: x.alta ? ym(x.altura) - 9 : ym(x.altura) + 19, 'text-anchor': a }, rot));
  }
  const rotulos = horas.filter(h => faixa > 30 || (h - PRIMEIRA) % 2).map(h => { const t = sv('text', { x: cx(h), y: H - 6, 'text-anchor': 'middle' }, `${h}h`); s.append(t); return [h, t]; });
  const marca = sv('text', { y: H - 6, 'text-anchor': 'middle', class: 'escolhida' }); s.append(marca);
  grafico.mira = () => { const x = cx(estado.hora); mira.setAttribute('x1', x); mira.setAttribute('x2', x); marca.setAttribute('x', x); marca.textContent = `${estado.hora}h`; for (const [h, t] of rotulos) t.style.display = Math.abs(h - estado.hora) <= (faixa > 30 ? 0 : 1) ? 'none' : ''; };
  grafico.mira();
  const pega = ev => { const r = s.getBoundingClientRect(), h = Math.min(ULTIMA, Math.max(PRIMEIRA, Math.floor((ev.clientX - r.left - e) / faixa) + PRIMEIRA)); if (h !== estado.hora) muda({ hora: h }); };
  s.addEventListener('pointerdown', pega); s.addEventListener('pointermove', ev => { if (ev.pointerType === 'mouse' || ev.buttons) pega(ev); });
  alvo.replaceChildren(s);
}

function tabela() {
  const p = praia(), d = estado.dia, no = P.nos[p.no], linhas = [];
  for (let h = PRIMEIRA; h <= ULTIMA; h++) {
    const i = idx(h, d); if (p.hb[i] == null) continue;
    linhas.push(el('tr', { 'aria-current': h === estado.hora ? 'true' : null }, el('th', { scope: 'row' }, `${h}h`), ...[p.nota[i] == null ? '–' : n1(p.nota[i]), tamanho(p.hb[i]), `${rumo(p.dir[i])}, ${n1(p.tpd[i])} s`, no.total[i] == null ? '–' : `${n1(no.total[i])} m`, p.kmh[i] == null ? '–' : `${rumo(p.vdir[i])}, ${p.kmh[i]} km/h, ${FAIXA_VENTO[P.ventos[p.vento[i]]]}`, `${n1(mare().nivel[i])} m`].map(t => el('td', {}, t))));
  }
  $('tabela').replaceChildren(el('thead', {}, el('tr', {}, ...['Hora', 'Nota', 'Onda na praia', 'Ondulação', 'Mar aberto', 'Vento', 'Maré'].map(t => el('th', { scope: 'col' }, t)))), el('tbody', {}, ...linhas));
}

const caminho = (pol, fx, fy) => pol.map(a => { let d = ''; for (let k = 0; k < a.length; k += 2) d += `${k ? 'L' : 'M'}${fx(a[k]).toFixed(1)} ${fy(a[k + 1]).toFixed(1)}`; return d + 'Z'; }).join('');

// O desenho da praia de perto usa quilômetros a partir do meio dela.
function perto() {
  const p = praia(), m = detalhe[p.id], i = idx();
  if (!m) return;
  const S = $('mar-perto').clientWidth || 400, v = { x0: m.vx - m.meia, x1: m.vx + m.meia, y0: m.vy - m.meia, y1: m.vy + m.meia }, k = S / (2 * m.meia), fx = x => (x - v.x0) * k, fy = y => (v.y1 - y) * k;
  if (marPerto?.id !== p.id) { marPerto = marPerto || {}; marPerto.id = p.id; marPerto.mar = marPerto.mar ? marPerto.mar.troca(m.fundo) : new Mar($('mar-perto'), m.fundo, undefined, 18); marPerto.trens = ''; }
  const trens = trensDaHora(p, i), chave = JSON.stringify(trens.slice(0, 2)), s = $('terra-perto');
  marPerto.mar.mostra(v, cores().gl);
  if (chave !== marPerto.trens) { marPerto.trens = chave; marPerto.mar.ondula(trens); }
  s.setAttribute('viewBox', `0 0 ${S} ${S}`);
  let areia = ''; for (let a = 0; a < m.areia.length; a += 2) areia += `${a ? 'L' : 'M'}${fx(m.areia[a]).toFixed(1)} ${fy(m.areia[a + 1]).toFixed(1)}`;
  s.replaceChildren(sv('path', { d: caminho(m.terra, fx, fy), fill: 'var(--terra)', stroke: 'var(--beira)', 'stroke-width': 2, 'stroke-linejoin': 'round' }), sv('path', { d: areia, fill: 'none', stroke: 'var(--areia)', 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  const bx = fx(0), by = fy(0), flecha = (x, y, graus, g, cor) => { const a = graus * Math.PI / 180, ux = Math.sin(a), uy = -Math.cos(a), d = `M${x - ux * g} ${y - uy * g}L${x + ux * g} ${y + uy * g}M${x + ux * (g - 9) - uy * 7} ${y + uy * (g - 9) + ux * 7}L${x + ux * g} ${y + uy * g}L${x + ux * (g - 9) + uy * 7} ${y + uy * (g - 9) - ux * 7}`; return [['var(--cartao)', 7], [cor, 3.4]].map(([c, w]) => sv('path', { d, fill: 'none', stroke: c, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); };
  if (p.kmh[i] != null) { const a = (p.vdir[i] + 180) * Math.PI / 180; for (const o of [-34, 0, 34]) s.append(...flecha(bx + Math.cos(a) * o, by + Math.sin(a) * o, p.vdir[i] + 180, 16 + Math.min(34, p.kmh[i]) * .9, 'var(--vento)')); }
  s.append(sv('text', { x: S - 12, y: 24, 'text-anchor': 'end' }, 'N ↑'));
  const t = trens[0], tipo = p.vento[i] == null ? null : P.ventos[p.vento[i]];
  s.setAttribute('aria-label', `Desenho de ${p.nome} às ${estado.hora}h`);
  $('legenda-perto').textContent = [`${p.nome} às ${estado.hora}h.`,
    t && p.entra[i] != null ? `Linhas brancas: a ondulação de ${rumo(p.dir[i])} dobrando pra entrar. Chega na areia com ${p.entra[i]}% da altura de mar aberto.` : null,
    tipo ? `Flechas laranja: vento ${rumo(p.vdir[i])}, aqui ${LADO[tipo]}.` : 'Sem dado de vento pra essa hora.', `A praia olha pra ${rumo(p.olha)}.`].filter(Boolean).join(' ');
}
async function abrePraia(id) {
  try { detalhe[id] ||= await fetch(`dados/mapa/${id}.json`, { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(`${id}: ${r.status}`); return r.json(); }); } catch (e) { console.error(e); return; }
  if (id !== estado.praia) return;
  mapa?.praia(id, detalhe[id]); ondula(); perto();
}

function detalhes() {
  const p = praia(), i = idx(), nota = p.nota[i], hb = p.hb[i], tp = p.tp[i];
  $('t-nota').textContent = nota == null ? 'Nota' : `Por que ${n1(nota)} às ${estado.hora}h`;
  $('t-trens').textContent = `De onde vem o mar às ${estado.hora}h`;
  if (nota != null) {
    const tipo = P.ventos[p.vento[i]], q = Object.fromEntries(Object.entries(p.partes).map(([k, v]) => [k, v[i]]));
    const frases = {
      tamanho: ['Tamanho', `${tamanho(hb)}, série ${corpo(hb)}`],
      periodo: ['Período médio', `${Math.round(tp)} s, ${tp < 7 ? 'curto: onda sem força' : tp < 9.5 ? 'o comum daqui' : tp < 11.5 ? 'bom pra esta costa' : 'longo: onda com força'}`],
      vento: ['Vento', `${p.kmh[i]} km/h, ${LADO[tipo]}`], mare: ['Maré', `${n1(mare().nivel[i])} m, ${mare().enche[i] ? 'enchendo' : 'secando'}`],
    };
    poe($('porque'), ...Object.entries(q).filter(([, v]) => v != null).map(([k, v]) => { const b = el('i'); b.style.width = `${100 * v / p.maximo[k]}%`; return el('div', { class: 'parcela' }, el('b', {}, frases[k][0]), el('span', {}, `${n1(v)} de ${n1(p.maximo[k]).replace(',0', '')}`), el('div', { class: 'medida' }, b), el('small', {}, frases[k][1])); }),
      p.teto[i] ? el('p', { class: 'aviso' }, `A soma daria mais, mas a nota trava aqui: ${p.teto[i]}.`) : null);
  } else $('porque').replaceChildren(el('p', {}, 'Falta vento ou onda nessa hora.'));
  const t = P.nos[p.no].trens.map((s, j) => s[i] && { h: s[i][0], tp: s[i][1], dir: s[i][2], hb: p.chega[j][i] || 0, vaga: j === 2 }).filter(Boolean).filter(x => x.h >= .05).sort((a, b) => b.hb - a.hb);
  poe($('trens'), ...t.map(x => el('div', { class: 'trem' }, seta(x.dir + 180), el('b', {}, `${x.vaga ? 'Vaga do vento' : 'Ondulação'} de ${rumo(x.dir)}, ${Math.round(x.tp)} s`), el('span', {}, x.hb < .12 ? `${n1(x.h)} m lá fora, só mexe o mar` : `${n1(x.h)} m lá fora, quebra com ${n1(x.hb)} m`))), t.length ? null : el('p', {}, 'Sem dado nessa hora.'));
  const j = p.dias[estado.dia], mes = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(P.dias[estado.dia].data + 'T12:00Z'));
  poe($('lugar'), el('p', {}, p.sobre), p.mare ? el('p', {}, p.mare) : null, j?.percentil ? el('p', {}, `O maior mar do dia passa ${j.percentil}% dos dias de ${mes} aqui, desde ${P.desde}.`) : null, el('p', { class: 'menor' }, p.certeza),
    p.camera ? null : el('p', { class: 'menor' }, 'Não achei câmera pública aqui. ', el('a', { href: `${REPO}?${new URLSearchParams({ title: `Câmera em ${p.nome}, ${p.cidade}`, body: 'Endereço da câmera: ' })}`, rel: 'noopener' }, 'Sabe de uma?')));
}

// ---- estado

function muda(novo, recalcula = false) {
  const antes = { ...estado }; Object.assign(estado, novo.praia ? { ...novo, regiao: acha(novo.praia).regiao } : novo);
  if (estado.hora == null) estado.hora = antes.hora;
  const outraRegiao = antes.regiao !== estado.regiao, outroDia = antes.dia !== estado.dia;
  if (outraRegiao && !novo.praia) estado.praia = regiao().dias[estado.dia].melhor || daRegiao()[0].id;
  const outraPraia = antes.praia !== estado.praia;
  if (outraPraia && novo.hora == null) estado.hora = praia().dias[estado.dia]?.pico ?? estado.hora;
  if (outraPraia && antes.praia) { try { history.replaceState(null, '', `#${estado.praia}`); } catch { /* dentro de um quadro isolado o endereço não muda */ } guarda('praia', estado.praia); }
  ondula(); pinos();
  if (outraRegiao || outroDia || recalcula) { escolhas(); minhas(); }
  if (outraPraia || outroDia || recalcula) comparaJanela();
  if (outraRegiao) cameras();
  if (outraPraia || outroDia || recalcula) { semana(); grafico(); camera(); } else grafico.mira?.();
  fala(); bussola(); leitura(); detalhes(); cabeca(); tabela();
  if (outraPraia) { abrePraia(estado.praia); conta.praia(estado.praia); } else perto();
}

// Só os nomes conhecidos viram links. Todos os endereços ficam aqui, fora do JSON.
const FONTES = new Map([
  ['Open-Meteo', 'https://open-meteo.com/'], ['MET Norway', 'https://api.met.no/'],
  ['NOAA', 'https://nomads.ncep.noaa.gov/'], ['DWD', 'https://www.dwd.de/']
]);
export function mostraFontes({ ondas, vento, largo }) {
  const mar = ondas.fonte || 'MFWAM da Météo-France via Open-Meteo';
  const licenca = new Set(['Open-Meteo', 'MET Norway']);
  const credito = texto => texto.split(/\b(Open-Meteo|MET Norway|NOAA|DWD)\b/).map(t => {
    if (!FONTES.has(t)) return t;
    return el('a', { href: FONTES.get(t) }, t + (licenca.delete(t) ? ' (CC BY 4.0)' : ''));
  });
  poe($('fonte-ondas'), ...credito(mar), ondas.mix_es ? '. No ES, o Mix ES combina 50% MFWAM, 30% GFS e 20% ECMWF na altura em mar aberto' : null);
  poe($('fonte-vento'), ...credito(vento.fonte));
  const outra = largo?.fonte && largo.fonte !== mar;
  poe($('fonte-largo'), ...(outra ? [el('b', {}, 'Mar aberto'), ' · ', ...credito(largo.fonte), '. '] : []),
    largo?.velho ? 'O mar aberto no mapa é da busca anterior. ' : null);
  $('reserva-ondas').textContent = ondas.reserva ? 'Nos picos com modelo reserva, há menos detalhe perto da costa.' : '';
}

function avisos() {
  const g = new Date(P.gerado_em), horas = (Date.now() - g) / 36e5, f = o => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o }).format(g);
  $('quando').textContent = `Previsão calculada em ${f({ day: 'numeric', month: 'long' })}, às ${f({ hour: '2-digit', minute: '2-digit' }).replace(':', 'h')}.${P.vento.velho || P.ondas.velho ? ' Uma das fontes não respondeu nesta rodada, e parte dos dados é da busca anterior.' : ''}`;
  mostraFontes(P);
  const velho = horas >= 24 || P.vento.velho || P.ondas.velho;
  const aviso = $('frescor');
  aviso.hidden = !velho;
  aviso.textContent = velho ? $('quando').textContent + ' Confira as condições no pico.' : '';
}

function semHoje() {
  document.querySelector('main').hidden = true;
  const aviso = $('frescor');
  aviso.hidden = false;
  poe(aviso, 'Sem previsão pra hoje. ', botao({class:'simples'}, () => location.reload(), 'Tentar de novo'));
}

const pega = (u, signal) => fetch(u, { cache: 'no-cache', signal }).then(r => { if (!r.ok) throw Error(u + ': ' + r.status); return r.json(); });
async function buscaPrevisao() {
  const controle = new AbortController(), prazo = setTimeout(() => controle.abort(), 20000);
  try { return await pega('dados/previsao.json', controle.signal); }
  finally { clearTimeout(prazo); }
}

// Só inicia mapa, conta e controles uma vez, quando houver dados pra hoje.
export async function primeiraPrevisao() {
  for (;;) {
    try {
      const p = await buscaPrevisao(), a = agoraLa(), selecao = datas(p.dias, a.data);
      if (selecao) return { p, a, selecao };
      semHoje();
    } catch {
      $('manchete').textContent = 'Não deu pra carregar a previsão';
      $('frase').textContent = 'Confira a conexão. Vou tentar de novo.';
    }
    await new Promise(resolve => {
      const tenta = () => {
        if (document.hidden) return;
        clearInterval(timer);
        removeEventListener('online', tenta);
        document.removeEventListener('visibilitychange', tenta);
        resolve();
      };
      const timer = setInterval(tenta, 120000);
      addEventListener('online', tenta);
      document.addEventListener('visibilitychange', tenta);
    });
  }
}

// O relógio confere a cada minuto. Com a rodada vencida, tenta no próximo minuto completo.
export function intervalo(gerado, minutos) {
  return (Date.now() - Date.parse(gerado) >= 24 * 36e5 ? 1 : minutos) * 60000;
}
function acompanha() {
  let ultima = Date.now(), hora = agoraLa().hora, buscando = false;
  const caixa = $('caixa');
  function aplica(proxima, data) {
    const selecao = datas(proxima.dias, data, P.dias[estado.dia].data);
    if (!selecao) return semHoje();
    if (proxima === P && P.hoje === selecao.hoje) return;
    // Os componentes carregados guardam as referências das praias e dos pinos.
    if (P.primeira !== proxima.primeira || P.ultima !== proxima.ultima ||
        P.praias.length !== proxima.praias.length || P.praias.some((p,i) => p.id !== proxima.praias[i].id)) {
      location.reload();
      return;
    }
    if (proxima !== P) {
      // O campo opcional desaparece quando a fonte principal volta.
      P.praias.forEach((p,i) => Object.assign(p, { fonte_ondas: null, modelos_cm: null, mix_es_cm: null }, proxima.praias[i]));
      P = { ...proxima, praias:P.praias };
      mapa?.atualizaLargo(P.largo);
      if (P.largo && mapa && !mapa.base.largo) {
        pega('dados/mapa/largo.json').then(grade => {
          mapa.atualizaLargo(P.largo, grade);
          ondula();
        }).catch(() => {}); // A previsão da praia segue disponível sem a grade.
      }
    }
    P.hoje = selecao.hoje;
    document.querySelector('main').hidden = false;
    avisos();
    muda({dia:selecao.dia}, true);
  }
  async function verifica(minutos) {
    if (document.hidden || caixa.open || buscando) return;
    const a = agoraLa(), virou = P.dias[P.hoje].data !== a.data;
    if (hora !== a.hora) { hora = a.hora; if (!virou) sugere(); }
    if (!virou && Date.now() - ultima < intervalo(P.gerado_em, minutos)) return;
    if (virou) aplica(P, a.data);
    buscando = true;
    try {
      const nova = await buscaPrevisao();
      if (caixa.open || document.hidden) { ultima = 0; return; }
      const data = agoraLa().data;
      if (Date.parse(nova.gerado_em) > Date.parse(P.gerado_em) && datas(nova.dias, data)) aplica(nova, data);
      else if (datas(P.dias, data)) avisos();
      ultima = Date.now();
    } catch {
      if (P.dias[P.hoje].data === a.data) {
        $('frescor').hidden = false;
        $('frescor').textContent = 'Não deu pra atualizar. ' + $('quando').textContent;
      }
    } finally { buscando = false; }
  }
  const volta = () => verifica(5);
  document.addEventListener('visibilitychange', volta);
  caixa.addEventListener('close', volta);
  addEventListener('pageshow', volta);
  addEventListener('online', () => { ultima = 0; volta(); });
  setInterval(() => verifica(15), 60000);
}

function tema() {
  const d = document.documentElement.dataset;
  for (const b of document.querySelectorAll('[data-tema]')) {
    const este = b.dataset.tema, nome = este === 'dark' ? 'Escuro' : 'Claro';
    b.replaceChildren(icone(este === 'dark' ? 'lua' : 'sol'), el('span', {}, nome)); b.setAttribute('aria-label', `Modo ${nome.toLowerCase()}`); b.setAttribute('aria-pressed', d.theme === este);
    b.onclick = () => { if (d.theme === este) return; d.theme = este; guarda('cores', este); tema(); mapa?.pinta(cores()); perto(); };
  }
  const neon = $('neon');
  neon.setAttribute('aria-pressed', d.paleta === 'neon');
  neon.onclick = () => {
    d.paleta = d.paleta === 'neon' ? 'praia' : 'neon';
    guarda('paleta', d.paleta);
    tema(); mapa?.pinta(cores()); perto();
  };
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(document.documentElement).getPropertyValue('--papel').trim();
}

// O que a conta dava pra uma praia num dia e hora; vai junto com o relato pra dar pra comparar depois.
function previsto(id, data, hora) {
  const p = acha(id), d = P.dias.findIndex(D => D.data === data), i = d < 0 || hora < PRIMEIRA || hora > ULTIMA ? -1 : idx(hora, d);
  return i < 0 || p.nota[i] == null ? null : { nota: p.nota[i], hb: p.hb[i], tp: p.tpd[i], dir: p.dir[i], kmh: p.kmh[i], vdir: p.vdir[i] };
}

async function começa() {
  tema();
  const tela = matchMedia('(min-width: 900px)');
  const ajusta = () => { document.querySelector('.direcao').open = tela.matches; };
  ajusta(); tela.addEventListener('change', ajusta);
  const { p, a, selecao } = await primeiraPrevisao();
  P = p;
  document.querySelector('main').hidden = false;
  PRIMEIRA = P.primeira; ULTIMA = P.ultima; POR_DIA = ULTIMA - PRIMEIRA + 1; $('hora').min = PRIMEIRA; $('hora').max = ULTIMA;
  const pedida = acha(location.hash.slice(1)), inicial = (pedida || acha(lembra('praia')))?.regiao || INICIAL;
  P.hoje = selecao.hoje; estado.dia = P.hoje;
  const j = (pedida || acha(lembra('praia')) || acha(P.regioes.find(g => g.id === inicial).dias[P.hoje].melhor))?.dias[P.hoje];
  if (j && a.data === P.dias[P.hoje].data && a.hora > j.fim && P.dias[P.hoje + 1]) estado.dia = P.hoje + 1; // a janela de hoje já passou
  const pedido = P.dias.findIndex(d=>d.data===new URLSearchParams(location.search).get('dia'));
  if (pedido >= P.hoje) estado.dia = pedido;
  preparaFiltros();
  legenda(); avisos();
  $('hora').oninput = e => muda({ hora: +e.target.value });
  $('antes').onclick = () => muda({ hora: Math.max(PRIMEIRA, estado.hora - 1) });
  $('depois').onclick = () => muda({ hora: Math.min(ULTIMA, estado.hora + 1) });
  addEventListener('hashchange', () => { const p = acha(location.hash.slice(1)); if (p && p.id !== estado.praia) olhaNoMapa({ praia: p.id }); });
  conta = ligaConta({ previsao: () => P, praias: P.praias, uf: id => id && acha(id) && regiao(acha(id).regiao).uf, agora: agoraLa, previsto, repo: REPO, aoMudar: () => { minhas(); if (estado.praia) { cabeca(); sugere(); } } });
  const salva = pedida || acha(lembra('praia'));
  muda(salva ? { praia: salva.id } : { regiao: inicial });
  acompanha();
  let larg = $('grafico').clientWidth; new ResizeObserver(() => { const l = $('grafico').clientWidth; if (l !== larg) { larg = l; grafico(); perto(); } }).observe($('grafico'));
  // A leitura da praia não espera pelos arquivos de mapa no 4G.
  let e;
  try {
    const [mod, ...dados] = await Promise.all([import('./mapa.js?v=mar11'),
      ...['costa', 'longe', 'regioes'].map(n => pega(`dados/mapa/${n}.json`)),
      P.largo ? pega('dados/mapa/largo.json').catch(() => null) : null]);
    ({ Mapa, temMapa } = mod); e = dados;
  } catch (erro) { console.error(erro); document.querySelector('.mapa').classList.add('sem'); }
  if (e) try { montaMapa({ costa: e[0], longe: e[1], largo: e[3], modelo: P.largo }, e[2]); } catch (erro) { console.error(erro); mapa = null; document.querySelector('.mapa').classList.add('sem'); }
  if (mapa) { if (detalhe[estado.praia]) mapa.praia(estado.praia, detalhe[estado.praia]); ondula(); pinos(); cabeca(); escolhas(); mapa.voa(daRegiao(), { duration: 0 }); }
}

if (typeof document !== 'undefined') começa().catch(e => { console.error(e); $('manchete').textContent = 'Não deu pra carregar a previsão'; $('frase').textContent = 'Confira a conexão e abra de novo.'; });
