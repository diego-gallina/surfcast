import { Mar } from './mar.js';

const $ = id => document.getElementById(id);
const RUMOS = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
const ROTULOS = [[2, 'Sem onda'], [4, 'Fraco'], [6, 'Dá para brincar'], [7.5, 'Bom'], [9, 'Muito bom'], [10.1, 'Clássico']];
const CORPO = [[.3, 'quase lisa'], [.5, 'na canela'], [.75, 'no joelho'], [1.1, 'na cintura'], [1.45, 'no peito'], [1.65, 'no ombro'], [2, 'na cabeça'], [2.8, 'passando da cabeça'], [99, 'dobrando a cabeça']];
const LADO = { calmo: 'quase parado', terral: 'de terra', 'terral de lado': 'de terra, meio de lado', lateral: 'de lado', 'maral de lado': 'do mar, meio de lado', maral: 'do mar' };
const FAIXA_VENTO = { calmo: 'calmo', terral: 'de terra', 'terral de lado': 'de terra', lateral: 'de lado', 'maral de lado': 'do mar', maral: 'do mar' };
const ESTADO = { ES: 'do Espírito Santo', SP: 'da Baixada Santista' };
const REPO = 'https://github.com/diego-gallina/surfcast/issues/new';
const INICIAL = 'guarapari'; // região de quem abre pela primeira vez
const MARGENS = { o: 40, l: 150, s: 40, n: 40 };

const rumo = g => RUMOS[Math.floor(((g + 22.5) % 360) / 45)];
const n1 = (x, c = 1) => x.toFixed(c).replace('.', ',');
const classe = n => ROTULOS.findIndex(([l]) => n < l);
const rotulo = n => ROTULOS[classe(n)][1];
const corpo = h => CORPO.find(([l]) => h < l)[1];
const tamanho = h => { const a = Math.round(6.3 * h) / 10, b = Math.round(10 * h) / 10; return b < .3 ? 'menos de 30 cm' : a === b ? `${n1(b)} m` : `${n1(a)} a ${n1(b)} m`; };
const horario = j => j.ini === j.fim ? `às ${j.ini}h` : `das ${j.ini}h às ${j.fim}h`;
const relogio = t => t.replace(/^0/, '').replace(':00', 'h').replace(':', 'h');
const maiuscula = s => s[0].toUpperCase() + s.slice(1);

// cria um elemento com texto seguro: nada vindo dos dados entra como HTML
function el(tag, attrs = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  e.append(...filhos.filter(f => f != null));
  return e;
}
function sv(tag, attrs = {}, ...filhos) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  e.append(...filhos.filter(f => f != null));
  return e;
}
// troca o conteúdo sem tirar o foco de quem navega por teclado
function poe(alvo, ...filhos) {
  const k = alvo.contains(document.activeElement) && document.activeElement.dataset.k;
  alvo.replaceChildren(...filhos.filter(f => f != null));
  if (k) alvo.querySelector(`[data-k="${k}"]`)?.focus({ preventScroll: true });
}
const seta = (graus, cor = 'currentColor') => { const s = sv('svg', { viewBox: '-12 -12 24 24', 'aria-hidden': 'true' }); s.append(sv('path', { d: 'M0 9V-8M-6 -2L0 -9L6 -2', fill: 'none', stroke: cor, 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', transform: `rotate(${graus})` })); return s; };
const DESENHOS = {
  camera: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h9A1.5 1.5 0 0 1 15 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 16.5ZM15 10.5l5-3v9l-5-3',
  sai: 'M9 6H6.5A1.5 1.5 0 0 0 5 7.5v10A1.5 1.5 0 0 0 6.5 19h10a1.5 1.5 0 0 0 1.5-1.5V15M13 5h6v6M19 5l-8 8',
  sol: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  lua: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
};
const icone = nome => sv('svg', { viewBox: '0 0 24 24', class: 'icone', 'aria-hidden': 'true' }, sv('path', { d: DESENHOS[nome], fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
const guarda = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem memória, tudo bem */ } };
const lembra = k => { try { return localStorage.getItem(k); } catch { return null; } };

let P, PRIMEIRA = 5, ULTIMA = 18, POR_DIA = 14, marGrande, marPerto, pinos = [], vez = 0;
const estado = { regiao: null, praia: null, dia: 0, hora: 8 }, mapas = {};

const agoraLa = () => { const f = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()); return { data: f.slice(0, 10), hora: +f.slice(11, 13) }; };
const acha = id => P.praias.find(p => p.id === id);
const praia = () => acha(estado.praia);
const regiao = () => P.regioes.find(g => g.id === estado.regiao);
const daRegiao = () => P.praias.filter(p => p.regiao === estado.regiao);
const mare = () => P.mares[praia().mare_de];
const idx = (h = estado.hora, d = estado.dia) => POR_DIA * d + h - PRIMEIRA;
const quando = d => { const k = d - P.hoje; return k === 0 ? 'Hoje' : k === 1 ? 'Amanhã' : maiuscula(P.dias[d].semana); };
const dias = () => P.dias.map((D, d) => [D, d]).filter(([, d]) => d >= P.hoje);

function cores() {
  const c = getComputedStyle(document.documentElement), h = n => { const x = c.getPropertyValue(n).trim(); return [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16) / 255); };
  return { raso: h('--mar-raso'), meio: h('--mar-meio'), fundo: h('--mar-fundo'), espuma: [1, 1, 1] };
}

// Os trens que valem a pena desenhar: os que mais chegam à praia, sem a vaga curta.
function trensDaHora(p, i) {
  const t = P.nos[p.no].trens.map((s, j) => s[i] && { h: s[i][0], tp: s[i][1], dir: s[i][2], hb: p.chega[j][i] || 0, vaga: j === 2 }).filter(Boolean);
  const bons = t.filter(x => x.hb > .1).sort((a, b) => b.hb - a.hb);
  return bons.length ? bons : t.sort((a, b) => b.h - a.h).slice(0, 1);
}

const caminho = (pol, fx, fy) => pol.map(a => { let d = ''; for (let k = 0; k < a.length; k += 2) d += `${k ? 'L' : 'M'}${fx(a[k]).toFixed(1)} ${fy(a[k + 1]).toFixed(1)}`; return d + 'Z'; }).join('');

// ---- o mapa da região

// Até onde o mapa vai antes de encostar no texto, que no computador fica à direita.
const livre = w => w < 900 ? w : document.querySelector('.fala').offsetLeft - 44;

// Enquadra as praias na parte livre da tela, com terra à esquerda para as etiquetas.
function vistaGeral(w, h) {
  const m = Object.values(mapas[estado.regiao].praias), cel = w < 900, lim = (c, f) => f(...m.map(p => p[c]));
  const x0 = lim('x', Math.min), x1 = lim('x', Math.max), y0 = lim('y', Math.min), y1 = lim('y', Math.max), deitada = x1 - x0 > y1 - y0;
  const e = cel ? (deitada ? 56 : 146) : Math.max(180, w * .15), d = cel ? w - 44 : livre(w) - 12, t = cel ? 40 : 64, b = cel ? (deitada ? 236 : 272) : h - 72;
  const k = Math.min((d - e) / (x1 - x0 || 1), (b - t) / (y1 - y0 || 1)), y = (y0 + y1) / 2 + (t + b) / 2 / k;
  return { x0: x0 - e / k, x1: x0 - e / k + w / k, y1: y, y0: y - h / k, k };
}

// Acha lugar para cada etiqueta sem cobrir as outras, os pontos vizinhos nem os fios.
// Tenta em várias ordens e fica com o arranjo mais limpo.
function arruma(ps, w, alto) {
  const A = 32, opcoes = [0, -18, 18, -35, 35, -54, 54, -74, 74, -96, 96, -120, 120].flatMap(dy => [[-1, dy], [1, dy]]);
  const caixa = (q, [lado, dy]) => ({ x: lado < 0 ? q.x - 13 - q.l : q.x + 13, y: q.y + dy - A / 2, l: q.l, ponta: lado < 0 ? q.x - 27 : q.x + 27 });
  const dentro = (x, y, c, f) => x > c.x - f && x < c.x + c.l + f && y > c.y - f && y < c.y + A + f;
  const fio = (q, c) => [.15, .3, .45, .6, .75, .9].map(t => [q.x + (c.ponta - q.x) * t, q.y + (c.y + A / 2 - q.y) * t]);
  const corta = (q, c, k) => fio(q, c).some(([x, y]) => dentro(x, y, k, 1)), passa = (q, c, r) => fio(q, c).some(([x, y]) => Math.hypot(x - r.x, y - r.y) < 10);
  const custo = (q, c, o) => {
    const sai = Math.max(0, 6 - c.x) + Math.max(0, c.x + c.l - w + 6) + Math.max(0, 6 - c.y) + Math.max(0, c.y + A - alto);
    let s = Math.abs(o[1]) * .7 + (o[0] > 0 ? 9 : 0) + (sai ? 400 + 40 * sai : 0);
    for (const r of ps) if (r !== q) {
      if (dentro(r.x, r.y, c, 7)) s += 160;
      if (o[1] && passa(q, c, r)) s += 90;
      if (!r.o) continue;
      const lx = Math.min(c.x + c.l, r.c.x + r.c.l) - Math.max(c.x, r.c.x) + 4, ly = Math.min(c.y, r.c.y) + A - Math.max(c.y, r.c.y) + 4;
      if (lx > 0 && ly > 0) s += 300 + lx * ly;
      if (o[1] && corta(q, c, r.c) || r.o[1] && corta(r, r.c, c)) s += 120;
    }
    return s;
  };
  let melhor = null;
  for (let ordem = 0; ordem < 2 * ps.length; ordem++) {
    const fila = ps.map((_, i) => ps[(i + ordem) % ps.length]); if (ordem >= ps.length) fila.reverse();
    for (const q of ps) q.o = null;
    for (let volta = 0; volta < 4; volta++) for (const q of fila) {
      let m = null; for (const o of opcoes) { const c = caixa(q, o), s = custo(q, c, o); if (!m || s < m.s) m = { s, o, c }; }
      q.o = m.o; q.c = m.c;
    }
    const total = ps.reduce((s, q) => s + custo(q, q.c, q.o), 0);
    if (!melhor || total < melhor.total) melhor = { total, r: ps.map(q => [q.o, q.c]) };
  }
  ps.forEach((q, i) => { [q.o, q.c] = melhor.r[i]; });
  return melhor.total;
}

// Refaz mapa e etiquetas; só quando muda a região ou o tamanho da tela.
function desenhaMar() {
  const c = $('topo'), w = c.clientWidth, h = c.clientHeight, v = vistaGeral(w, h), m = mapas[estado.regiao], fx = x => (x - v.x0) * v.k, fy = y => (v.y1 - y) * v.k;
  pinos = daRegiao().map(p => {
    const b = el('button', { type: 'button', class: 'pino', 'data-k': p.id }, el('i'), p.nome);
    b.onclick = () => vai({ praia: p.id });
    return { p, b, x: fx(m.praias[p.id].x), y: fy(m.praias[p.id].y) };
  });
  poe($('pinos'), ...pinos.map(q => q.b));
  for (const q of pinos) q.l = q.b.offsetWidth;
  arruma(pinos, livre(w), w < 900 ? 300 : h - 24);
  for (const q of pinos) { q.b.classList.toggle('esq', q.o[0] < 0); q.b.style.left = `${q.c.x}px`; q.b.style.top = `${q.c.y}px`; }
  const s = $('terra'); s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.replaceChildren(sv('path', { d: caminho(m.terra, fx, fy), fill: 'var(--terra)', stroke: 'var(--areia)', 'stroke-width': 2, 'stroke-linejoin': 'round' }),
    ...pinos.filter(q => q.o[1]).map(q => sv('line', { x1: q.x, y1: q.y, x2: q.c.ponta, y2: q.c.y + 16, stroke: 'var(--papel)', 'stroke-width': 2.5 })),
    ...pinos.map(q => sv('circle', { cx: q.x, cy: q.y, r: 5, fill: 'var(--forte)', stroke: 'var(--papel)', 'stroke-width': 2 })));
  marGrande.mostra(v, cores());
}

function pintaPinos() {
  for (const { p, b } of pinos) {
    const nota = p.nota[idx()], i = b.firstChild;
    i.className = nota == null ? '' : `n${classe(nota)}`; i.textContent = nota == null ? '–' : n1(nota);
    b.setAttribute('aria-pressed', p.id === estado.praia);
    b.setAttribute('aria-label', `${p.nome}, ${estado.hora}h: ${nota == null ? 'sem nota' : `nota ${n1(nota)}, ${rotulo(nota).toLowerCase()}`}`);
  }
}

function escolhas() {
  poe($('regioes'), ...P.regioes.map(g => {
    const m = acha(g.dias[estado.dia].melhor)?.dias[estado.dia], aqui = g.id === estado.regiao;
    const b = el('button', { type: 'button', 'data-k': g.id, 'aria-pressed': aqui }, m ? el('i', { class: `n${classe(m.nota)}`, title: `melhor nota ${quando(estado.dia).toLowerCase()}` }, n1(m.nota)) : null, g.nome);
    b.onclick = () => vai({ regiao: g.id });
    return b;
  }));
  const n = $('regioes'), b = n.querySelector('[aria-pressed="true"]');
  if (n.dataset.em !== estado.regiao) { n.dataset.em = estado.regiao; n.scrollTo({ left: b.offsetLeft - (n.clientWidth - b.offsetWidth) / 2 }); }
  poe($('destaque'), ...Object.entries(P.estados).map(([uf, ds]) => {
    const p = acha(ds[estado.dia].melhor), j = p?.dias[estado.dia], q = quando(estado.dia).toLowerCase();
    if (!j) return el('p', {}, `Sem previsão ${ESTADO[uf]} para ${q}.`);
    const b = el('button', { type: 'button', 'data-k': uf }, el('span', {}, `Melhor ${ESTADO[uf]}, ${q}`), el('strong', {}, p.nome), el('i', { class: `n${classe(j.nota)}` }, n1(j.nota)), el('small', {}, `${maiuscula(horario(j))}, ${tamanho(j.hb)}`));
    b.onclick = () => vai({ praia: p.id, hora: j.pico });
    return b;
  }));
}

function sinais() {
  const p = praia(), i = idx(), t = trensDaHora(p, i)[0], l = [];
  if (t) l.push(el('li', {}, seta(t.dir + 180), `Swell ${rumo(t.dir)}, ${Math.round(t.tp)} s`));
  if (p.kmh[i] != null) l.push(el('li', {}, seta(p.vdir[i] + 180), `Vento ${rumo(p.vdir[i])}, ${p.kmh[i]} km/h`));
  $('sinais').replaceChildren(...l);
}

function fala() {
  const p = praia(), D = regiao().dias[estado.dia], j = p.dias[estado.dia], q = quando(estado.dia);
  $('manchete').textContent = !j ? `${q} ainda sem previsão` : D.melhor === p.id ? D.manchete.replace('{quando}', q) : `${p.nome} ${q.toLowerCase()}: ${j.rotulo.toLowerCase()}, ${horario(j)}`;
  $('frase').textContent = j ? j.texto : '';
  $('hora').value = estado.hora;
  $('hora-txt').textContent = `${estado.hora}h`;
  $('hora').setAttribute('aria-valuetext', `${estado.hora} horas`);
  const partes = []; // trilho pintado com a nota de cada hora
  for (let k = 0; k < POR_DIA; k++) { const n = p.nota[idx(PRIMEIRA + k)], c = n == null ? '#ffffff55' : `var(--n${classe(n)})`; partes.push(`${c} ${100 * k / POR_DIA}% ${100 * (k + 1) / POR_DIA}%`); }
  $('hora').style.setProperty('--trilho', `linear-gradient(to right, ${partes.join(', ')})`);
}

// ---- as tabelas da semana

const cabecalho = () => el('thead', {}, el('tr', {}, el('td'), ...dias().map(([D, d]) => el('th', { scope: 'col' }, d === P.hoje ? 'hoje' : D.semana.slice(0, 3), el('span', {}, String(+D.data.slice(8)))))));

function celula(p, d, chave, extra, abre) {
  const j = p?.dias[d];
  if (!j) return el('td', {}, '–');
  const b = el('button', { type: 'button', 'data-k': chave, class: `n${classe(j.nota)}`, 'aria-pressed': p.id === estado.praia && d === estado.dia, 'aria-label': `${p.nome}, ${quando(d).toLowerCase()}, dia ${+P.dias[d].data.slice(8)}: nota ${n1(j.nota)}, ${j.rotulo.toLowerCase()}, ${horario(j)}` }, n1(j.nota), extra ? el('small', {}, extra) : null);
  b.onclick = () => abre({ praia: p.id, dia: d, hora: j.pico });
  return el('td', {}, b);
}

function semana() {
  const g = regiao(), juntos = []; // dias seguidos com a mesma confiança viram um trecho só
  for (const [, d] of dias()) { const c = g.dias[d].confianca; if (juntos.at(-1)?.[0] === c) juntos.at(-1)[1]++; else juntos.push([c, 1]); }
  $('t-semana').textContent = `A semana ${g.em}`;
  $('ajuda').textContent = `Nota da melhor janela de cada dia, de 0 a 10. Toque numa nota para abrir.${g.uf === 'SP' ? ' Aqui ela é estimativa: a régua foi feita para o mar do Espírito Santo.' : ''}`;
  poe($('semana'), cabecalho(),
    el('tbody', {}, ...daRegiao().map(p => el('tr', {}, el('th', { scope: 'row' }, p.nome, p.camera ? el('span', { class: 'tem', title: 'tem câmera ao vivo' }, icone('camera'), el('span', { class: 'so-leitor' }, ', tem câmera ao vivo')) : null), ...dias().map(([, d]) => celula(p, d, `${p.id}-${d}`, null, vai))))),
    el('tfoot', {}, el('tr', {}, el('th', { scope: 'row' }, 'Confiança'), ...juntos.map(([c, n]) => el('td', { colspan: n }, el('span', {}, c))))));
  poe($('litoral'), cabecalho(), el('tbody', {}, ...P.regioes.map(r => el('tr', {}, el('th', { scope: 'row' }, r.nome),
    ...dias().map(([, d]) => { const p = acha(r.dias[d].melhor); return celula(p, d, `${r.id}-${d}`, p?.nome, n => { vai(n); $('topo').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }); })))));
}

const legenda = () => $('legenda').replaceChildren(...ROTULOS.map(([l, r], k) => el('li', {}, el('i', { class: `n${k}` }), `${r} (${k === 0 ? 'até 2' : k === 5 ? '9 ou mais' : `${String(ROTULOS[k - 1][0]).replace('.', ',')} a ${String(l).replace('.', ',')}`})`)));

// ---- a praia escolhida

function cabeca() {
  const p = praia(), j = p.dias[estado.dia], D = P.dias[estado.dia], S = regiao().dias[estado.dia];
  $('t-praia').textContent = `${p.nome}, ${quando(estado.dia).toLowerCase()} ${+D.data.slice(8)}`;
  $('resumo').textContent = `${p.cidade}. ${j ? `Melhor janela ${horario(j)}, nota ${n1(j.nota)} (${j.rotulo.toLowerCase()}). ${j.vento_dia} Sol das ${relogio(S.nasce)} às ${relogio(S.poe)}${D.sizigia ? `, lua ${D.fase}: maré de amplitude maior` : ''}.` : 'Sem previsão para este dia.'}`;
  $('contar').href = `${REPO}?${new URLSearchParams({ template: 'sessao.yml', title: `${p.nome}, ${D.data}`, praia: `${p.nome}, ${p.cidade}`, quando: `${D.data}, ${estado.hora}h`, previsto: p.nota[idx()] == null ? '' : `nota ${n1(p.nota[idx()])}, ${tamanho(p.hb[idx()])}, ${rumo(p.dir[idx()])} ${n1(p.tpd[idx()])} s, vento ${rumo(p.vdir[idx()])} ${p.kmh[idx()]} km/h` })}`;
}

// A imagem só carrega quando alguém pede: nada de fora entra na página antes do toque.
function camera() {
  const p = praia(), c = p.camera, caixa = $('camera');
  if (caixa.dataset.praia === p.id) return;
  caixa.dataset.praia = p.id;
  if (!c) return caixa.replaceChildren();
  if (c.tipo === 'link') return poe(caixa, el('a', { class: 'botao', href: c.url, target: '_blank', rel: 'noopener' }, icone('camera'), `Ver câmera (${c.dono})`, icone('sai')));
  const src = c.tipo === 'windy' ? `https://webcams.windy.com/webcams/public/embed/player/${c.id}/day`
    : `https://www.youtube-nocookie.com/embed/${c.video ? `${c.video}?` : `live_stream?channel=${c.canal}&`}autoplay=1&mute=1&playsinline=1&rel=0`;
  const abre = el('button', { type: 'button', class: 'botao', 'data-k': 'abre' }, icone('camera'), c.tipo === 'windy' ? 'Ver a câmera de hoje' : 'Ver a câmera ao vivo');
  abre.onclick = () => {
    const a = agoraLa(), i = POR_DIA * P.hoje + a.hora - PRIMEIRA, vale = P.dias[P.hoje].data === a.data && a.hora >= PRIMEIRA && a.hora <= ULTIMA && p.nota[i] != null;
    const fecha = el('button', { type: 'button', class: 'simples' }, 'Fechar câmera'); fecha.onclick = () => { delete caixa.dataset.praia; camera(); caixa.querySelector('button')?.focus(); };
    caixa.replaceChildren(el('figure', { class: 'ao-vivo' },
      el('div', { class: 'tela' }, el('iframe', { src, title: `Câmera em ${p.nome}`, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: '', referrerpolicy: 'strict-origin-when-cross-origin' })),
      el('figcaption', {}, el('span', {}, vale ? `Para agora, às ${a.hora}h, a conta dá ondas de ${tamanho(p.hb[i])} e vento ${rumo(p.vdir[i])} de ${p.kmh[i]} km/h. Bate com a imagem? ` : '', `Câmera: ${c.dono}. `, el('a', { href: c.url, target: '_blank', rel: 'noopener' }, 'Se não abrir aqui, veja lá'), '.'), fecha)));
  };
  poe(caixa, abre);
}

function leitura() {
  const p = praia(), i = idx(), nota = p.nota[i], c = $('leitura');
  if (nota == null) { c.replaceChildren(el('b', {}, `${estado.hora}h`), 'Sem previsão completa para esta hora'); return; }
  c.replaceChildren(el('b', {}, `${estado.hora}h: nota ${n1(nota)}, ${rotulo(nota).toLowerCase()}`),
    `${tamanho(p.hb[i])}, ${corpo(p.hb[i])}. Vento ${rumo(p.vdir[i])} ${LADO[P.ventos[p.vento[i]]]}, ${p.kmh[i]} km/h. Maré ${n1(mare().nivel[i])} m, ${mare().enche[i] ? 'enchendo' : 'secando'}.`);
}

function grafico() {
  const alvo = $('grafico'), W = alvo.clientWidth, p = praia(), d = estado.dia, no = P.nos[p.no], j = p.dias[d];
  const horas = Array.from({ length: POR_DIA }, (_, k) => PRIMEIRA + k), e = 30, dirMar = 6, faixa = (W - e - dirMar) / horas.length, cx = h => e + (h - PRIMEIRA + .5) * faixa;
  const hOnda = 158, yOnda = 26, yVento = yOnda + hOnda + 34, yMare = yVento + 92, hMare = 84, H = yMare + hMare + 34;
  const vals = horas.flatMap(h => [p.hb[idx(h, d)], no.total[idx(h, d)]]).filter(v => v != null), topo = Math.max(1, Math.ceil((Math.max(...vals, 0) + .12) * 2) / 2), y = v => yOnda + hOnda * (1 - v / topo);
  const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': `Onda, vento e maré hora a hora em ${p.nome}. Os mesmos números estão na tabela abaixo.` });
  if (j) s.append(sv('rect', { x: cx(j.ini) - faixa / 2, y: yOnda - 4, width: (j.fim - j.ini + 1) * faixa, height: H - yOnda - 18, rx: 6, class: 'janela' }));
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
  // vento
  s.append(sv('text', { x: 0, y: yVento - 6, class: 'titulo' }, 'Vento, km/h'));
  let ini = null, tipo = null;
  const fecha = ate => { if (tipo == null) return; const a = cx(ini) - faixa / 2 + 2, b = cx(ate) + faixa / 2 - 2; s.append(sv('line', { x1: a, x2: b, y1: yVento + 52, y2: yVento + 52, stroke: 'var(--tinta2)', 'stroke-width': 2, 'stroke-linecap': 'round' })); if (b - a > 7.2 * tipo.length) s.append(sv('text', { x: (a + b) / 2, y: yVento + 68, 'text-anchor': 'middle' }, tipo)); };
  for (const h of horas) {
    const i = idx(h, d), t = p.vento[i] == null ? null : FAIXA_VENTO[P.ventos[p.vento[i]]];
    if (t !== tipo) { fecha(h - 1); ini = h; tipo = t; }
    if (t == null) continue;
    s.append(sv('path', { d: 'M0 8V-7M-5 -2L0 -8L5 -2', transform: `translate(${cx(h)} ${yVento + 14}) rotate(${p.vdir[i] + 180})`, fill: 'none', stroke: 'var(--tinta)', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
      sv('text', { x: cx(h), y: yVento + 42, 'text-anchor': 'middle' }, String(p.kmh[i])));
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
  const pega = ev => { const r = s.getBoundingClientRect(), h = Math.min(ULTIMA, Math.max(PRIMEIRA, Math.floor((ev.clientX - r.left - e) / faixa) + PRIMEIRA)); if (h !== estado.hora) vai({ hora: h }); };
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

// O mapa de perto usa quilômetros a partir do meio da praia.
function perto() {
  const p = praia(), m = mapas[p.regiao].praias[p.id], i = idx(), S = $('mar-perto').clientWidth || 400, v = { x0: m.vx - m.meia, x1: m.vx + m.meia, y0: m.vy - m.meia, y1: m.vy + m.meia }, k = S / (2 * m.meia), fx = x => (x - v.x0) * k, fy = y => (v.y1 - y) * k;
  if (marPerto?.id !== p.id) { marPerto = marPerto || {}; marPerto.id = p.id; marPerto.mar = marPerto.mar ? marPerto.mar.troca(m.fundo) : new Mar($('mar-perto'), m.fundo, undefined, 18); marPerto.trens = ''; }
  const trens = trensDaHora(p, i), chave = JSON.stringify(trens.slice(0, 2)), s = $('terra-perto');
  marPerto.mar.mostra(v, cores());
  if (chave !== marPerto.trens) { marPerto.trens = chave; marPerto.mar.ondula(trens); }
  s.setAttribute('viewBox', `0 0 ${S} ${S}`);
  let areia = ''; for (let a = 0; a < m.areia.length; a += 2) areia += `${a ? 'L' : 'M'}${fx(m.areia[a]).toFixed(1)} ${fy(m.areia[a + 1]).toFixed(1)}`;
  s.replaceChildren(sv('path', { d: caminho(m.terra, fx, fy), fill: 'var(--terra)', stroke: 'var(--areia)', 'stroke-width': 2, 'stroke-linejoin': 'round' }), sv('path', { d: areia, fill: 'none', stroke: 'var(--areia)', 'stroke-width': 8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  const bx = fx(0), by = fy(0);
  if (p.kmh[i] != null) { // três flechas atravessando a praia no rumo do vento
    const a = (p.vdir[i] + 180) * Math.PI / 180, ux = Math.sin(a), uy = -Math.cos(a), g = 16 + Math.min(34, p.kmh[i]) * .9;
    for (const o of [-34, 0, 34]) {
      const x = bx - uy * o, y = by + ux * o, d = `M${x - ux * g} ${y - uy * g}L${x + ux * g} ${y + uy * g}M${x + ux * (g - 9) - uy * 7} ${y + uy * (g - 9) + ux * 7}L${x + ux * g} ${y + uy * g}L${x + ux * (g - 9) + uy * 7} ${y + uy * (g - 9) - ux * 7}`;
      s.append(sv('path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 6.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }), sv('path', { d, fill: 'none', stroke: 'var(--flecha)', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    }
  }
  s.append(sv('text', { x: S - 12, y: 24, 'text-anchor': 'end' }, 'N ↑'));
  const t = trens[0], tipo = p.vento[i] == null ? null : P.ventos[p.vento[i]];
  s.setAttribute('aria-label', `Mapa de ${p.nome} às ${estado.hora}h`);
  $('legenda-perto').textContent = [`${p.nome} às ${estado.hora}h.`,
    t && p.entra[i] != null ? `Linhas brancas: cristas da ondulação de ${rumo(p.dir[i])}, que chega à areia com ${p.entra[i]}% da altura de mar aberto.` : null,
    tipo ? `Flechas: vento ${rumo(p.vdir[i])}, que aqui sopra ${LADO[tipo]}.` : 'Sem dado de vento para esta hora.',
    `A praia olha para ${rumo(p.olha)}.`].filter(Boolean).join(' ');
}

function detalhes() {
  const p = praia(), i = idx(), nota = p.nota[i], hb = p.hb[i], tp = p.tp[i];
  $('t-nota').textContent = nota == null ? 'Nota' : `Por que ${n1(nota)} às ${estado.hora}h`;
  $('t-trens').textContent = `De onde vem o mar às ${estado.hora}h`;
  if (nota != null) {
    const tipo = P.ventos[p.vento[i]], q = Object.fromEntries(Object.entries(p.partes).map(([k, v]) => [k, v[i]]));
    const frases = {
      tamanho: ['Tamanho', `${tamanho(hb)}, ${corpo(hb)} nas séries`],
      periodo: ['Período médio', `${Math.round(tp)} s, ${tp < 7 ? 'curto: onda sem força' : tp < 9.5 ? 'o comum daqui' : tp < 11.5 ? 'bom para esta costa' : 'longo: onda com força'}`],
      vento: ['Vento', `${p.kmh[i]} km/h, ${LADO[tipo]}`],
      mare: ['Maré', `${n1(mare().nivel[i])} m, ${mare().enche[i] ? 'enchendo' : 'secando'}`],
    };
    poe($('porque'), ...Object.entries(q).filter(([, v]) => v != null).map(([k, v]) => { const b = el('i'); b.style.width = `${100 * v / p.maximo[k]}%`; return el('div', { class: 'parcela' }, el('b', {}, frases[k][0]), el('span', {}, `${n1(v)} de ${n1(p.maximo[k]).replace(',0', '')}`), el('div', { class: 'barra' }, b), el('small', {}, frases[k][1])); }),
      p.teto[i] ? el('p', { class: 'aviso' }, `A soma daria mais, mas a nota para aqui: ${p.teto[i]}.`) : null);
  } else $('porque').replaceChildren(el('p', {}, 'Falta vento ou onda para esta hora.'));
  const t = P.nos[p.no].trens.map((s, j) => s[i] && { h: s[i][0], tp: s[i][1], dir: s[i][2], hb: p.chega[j][i] || 0, vaga: j === 2 }).filter(Boolean).filter(x => x.h >= .05).sort((a, b) => b.hb - a.hb);
  poe($('trens'), ...t.map(x => el('div', { class: 'trem' }, seta(x.dir + 180), el('b', {}, `${x.vaga ? 'Vaga do vento' : 'Ondulação'} de ${rumo(x.dir)}, ${Math.round(x.tp)} s`), el('span', {}, x.hb < .12 ? `${n1(x.h)} m lá fora, só mexe o mar` : `${n1(x.h)} m lá fora, quebra com ${n1(x.hb)} m`))), t.length ? null : el('p', {}, 'Sem dado para esta hora.'));
  const j = p.dias[estado.dia], mes = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(P.dias[estado.dia].data + 'T12:00Z'));
  poe($('lugar'), el('p', {}, p.sobre), p.mare ? el('p', {}, p.mare) : null, j?.percentil ? el('p', {}, `O maior mar do dia passa ${j.percentil}% dos dias de ${mes} aqui, desde ${P.desde}.`) : null, el('p', { class: 'menor' }, p.certeza),
    p.camera ? null : el('p', { class: 'menor' }, 'Não achei câmera pública aqui. ', el('a', { href: `${REPO}?${new URLSearchParams({ title: `Câmera em ${p.nome}, ${p.cidade}`, body: 'Endereço da câmera: ' })}`, rel: 'noopener' }, 'Sabe de uma?')));
}

// ---- estado

const carrega = async id => { mapas[id] ||= await fetch(`dados/mapas/${id}.json`, { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(`mapa ${id}: ${r.status}`); return r.json(); }); };

// Muda o que estiver em `novo`; se for outra região, espera o mapa dela chegar.
async function vai(novo) {
  const id = novo.praia ? acha(novo.praia).regiao : novo.regiao ?? estado.regiao, minha = ++vez;
  if (!mapas[id]) {
    $('topo').setAttribute('aria-busy', 'true');
    try { await carrega(id); } catch (e) { console.error(e); if (minha === vez) $('frase').textContent = 'Não deu para carregar o mapa desta região. Verifique a conexão e toque de novo.'; return; } finally { if (minha === vez) $('topo').removeAttribute('aria-busy'); }
    if (minha !== vez) return; // outro toque veio depois
  }
  muda({ ...novo, regiao: id });
}

function muda(novo) {
  const antes = { ...estado }; Object.assign(estado, novo);
  const outraRegiao = antes.regiao !== estado.regiao, outroDia = antes.dia !== estado.dia;
  if (outraRegiao && !novo.praia) estado.praia = regiao().dias[estado.dia].melhor || daRegiao()[0].id;
  const outraPraia = antes.praia !== estado.praia;
  if (outraPraia && novo.hora == null) estado.hora = praia().dias[estado.dia]?.pico ?? estado.hora;
  if (outraPraia && antes.praia) { try { history.replaceState(null, '', `#${estado.praia}`); } catch { /* dentro de um quadro isolado o endereço não muda */ } guarda('praia', estado.praia); }
  if (outraRegiao) {
    const f = mapas[estado.regiao].fundo;
    if (marGrande) marGrande.troca(f, MARGENS); else marGrande = new Mar($('mar'), f, MARGENS);
    desenhaMar();
  }
  marGrande.ondula(trensDaHora(praia(), idx()));
  if (outraRegiao || outroDia) escolhas();
  if (outraPraia || outroDia) { semana(); grafico(); camera(); } else grafico.mira?.();
  pintaPinos(); sinais(); fala(); leitura(); detalhes(); perto(); cabeca(); tabela();
}

function avisos() {
  const g = new Date(P.gerado_em), horas = (Date.now() - g) / 36e5, f = o => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o }).format(g);
  $('quando').textContent = `Previsão calculada em ${f({ day: 'numeric', month: 'long' })}, às ${f({ hour: '2-digit', minute: '2-digit' }).replace(':', 'h')}.${P.vento.velho || P.ondas.velho ? ' Uma das fontes não respondeu nesta rodada, e parte dos dados é da busca anterior.' : ''}`;
  $('fonte-vento').textContent = P.vento.fonte;
  if (horas > 40) document.querySelector('main').prepend(el('p', { class: 'erro' }, `Atenção: a última atualização foi há ${Math.floor(horas / 24)} ${horas < 48 ? 'dia' : 'dias'}. Os números podem estar velhos.`));
}

const sistema = matchMedia('(prefers-color-scheme: dark)');
function tema() {
  const d = document.documentElement.dataset, escuro = d.theme ? d.theme === 'dark' : sistema.matches, b = $('tema'), nome = `Mudar para o modo ${escuro ? 'claro' : 'escuro'}`;
  b.replaceChildren(icone(escuro ? 'sol' : 'lua')); b.setAttribute('aria-label', nome); b.title = nome;
  b.onclick = () => { d.theme = escuro ? 'light' : 'dark'; guarda('tema', d.theme); };
}

async function começa() {
  tema();
  P = await fetch('dados/previsao.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(`previsão: ${r.status}`); return r.json(); });
  PRIMEIRA = P.primeira; ULTIMA = P.ultima; POR_DIA = ULTIMA - PRIMEIRA + 1; $('hora').min = PRIMEIRA; $('hora').max = ULTIMA;
  const a = agoraLa(), pedida = location.hash.slice(1), ultima = acha(lembra('praia'));
  P.hoje = Math.max(0, P.dias.findIndex(D => D.data === a.data));
  const inicial = acha(pedida)?.regiao || ultima?.regiao || INICIAL;
  estado.dia = P.hoje;
  const j = (acha(pedida) || acha(P.regioes.find(g => g.id === inicial).dias[P.hoje].melhor))?.dias[P.hoje];
  if (j && a.data === P.dias[P.hoje].data && a.hora > j.fim && P.dias[P.hoje + 1]) estado.dia = P.hoje + 1; // a janela de hoje já passou
  await carrega(inicial);
  legenda(); avisos();
  $('hora').oninput = e => vai({ hora: +e.target.value });
  $('antes').onclick = () => vai({ hora: Math.max(PRIMEIRA, estado.hora - 1) });
  $('depois').onclick = () => vai({ hora: Math.min(ULTIMA, estado.hora + 1) });
  addEventListener('hashchange', () => { const p = acha(location.hash.slice(1)); if (p && p.id !== estado.praia) vai({ praia: p.id }); });
  muda(acha(pedida) ? { regiao: inicial, praia: pedida } : { regiao: inicial });
  const refaz = () => { desenhaMar(); pintaPinos(); grafico(); perto(); };
  let larg = `${innerWidth} ${$('grafico').clientWidth}`;
  new ResizeObserver(() => { const l = `${innerWidth} ${$('grafico').clientWidth}`; if (l !== larg) { larg = l; refaz(); } }).observe($('grafico'));
  const outroTema = () => { tema(); refaz(); };
  sistema.addEventListener('change', outroTema);
  new MutationObserver(outroTema).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  document.fonts?.ready.then(refaz); // a largura das etiquetas depende da letra
}

começa().catch(e => { console.error(e); $('manchete').textContent = 'Não deu para carregar a previsão'; $('frase').textContent = 'Verifique a conexão e abra de novo.'; });
