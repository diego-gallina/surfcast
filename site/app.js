import { Mar } from './mar.js';

const $ = id => document.getElementById(id);
const RUMOS = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
const ROTULOS = [[2, 'Sem onda'], [4, 'Fraco'], [6, 'Dá para brincar'], [7.5, 'Bom'], [9, 'Muito bom'], [10.1, 'Clássico']];
const CORPO = [[.3, 'quase lisa'], [.5, 'na canela'], [.75, 'no joelho'], [1.1, 'na cintura'], [1.45, 'no peito'], [1.65, 'no ombro'], [2, 'na cabeça'], [2.8, 'passando da cabeça'], [99, 'dobrando a cabeça']];
const LADO = { calmo: 'quase parado', terral: 'de terra', 'terral de lado': 'de terra, meio de lado', lateral: 'de lado', 'maral de lado': 'do mar, meio de lado', maral: 'do mar' };
const FAIXA_VENTO = { calmo: 'calmo', terral: 'de terra', 'terral de lado': 'de terra', lateral: 'de lado', 'maral de lado': 'do mar', maral: 'do mar' };
const PRIMEIRA = 5, ULTIMA = 18;

const rumo = g => RUMOS[Math.floor(((g + 22.5) % 360) / 45)];
const n1 = (x, c = 1) => x.toFixed(c).replace('.', ',');
const classe = n => ROTULOS.findIndex(([l]) => n < l);
const rotulo = n => ROTULOS[classe(n)][1];
const corpo = h => CORPO.find(([l]) => h < l)[1];
const tamanho = h => { const a = Math.round(6.3 * h) / 10, b = Math.round(10 * h) / 10; return b < .3 ? 'menos de 30 cm' : a === b ? `${n1(b)} m` : `${n1(a)} a ${n1(b)} m`; };
const horario = j => j.ini === j.fim ? `às ${j.ini}h` : `das ${j.ini}h às ${j.fim}h`;
const relogio = t => t.replace(/^0/, '').replace(':', 'h');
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
const poe = (alvo, ...filhos) => alvo.replaceChildren(...filhos.filter(f => f != null));
const seta = (graus, cor = 'currentColor') => { const s = sv('svg', { viewBox: '-12 -12 24 24', 'aria-hidden': 'true' }); s.append(sv('path', { d: 'M0 9V-8M-6 -2L0 -9L6 -2', fill: 'none', stroke: cor, 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', transform: `rotate(${graus})` })); return s; };

let P, M, marGrande, marPerto, estado = { dia: 0, praia: null, hora: 8 };

const agoraES = () => { const f = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()); return { data: f.slice(0, 10), hora: +f.slice(11, 13), min: +f.slice(14, 16) }; };
const praia = () => P.praias.find(p => p.id === estado.praia);
const idx = (h = estado.hora, d = estado.dia) => 24 * d + h;
const quando = d => { const k = d - P.hoje; return k === 0 ? 'Hoje' : k === 1 ? 'Amanhã' : maiuscula(P.dias[d].semana); };

function cores() {
  const c = getComputedStyle(document.documentElement), h = n => { const x = c.getPropertyValue(n).trim(); return [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16) / 255); };
  return { fundo: h('--mar-fundo'), raso: h('--mar-raso'), espuma: [1, 1, 1] };
}

// Os trens que valem a pena desenhar: os que mais chegam à praia, sem a vaga curta.
function trensDaHora(p, i) {
  const t = P.nos[p.no].trens.map((s, j) => s[i] && { h: s[i][0], tp: s[i][1], dir: s[i][2], hb: p.chega[j][i] || 0, vaga: j === 2 }).filter(Boolean);
  const bons = t.filter(x => x.hb > .1).sort((a, b) => b.hb - a.hb);
  return bons.length ? bons : t.sort((a, b) => b.h - a.h).slice(0, 1);
}

const caminho = (pol, fx, fy) => pol.map(a => { let d = ''; for (let k = 0; k < a.length; k += 2) d += `${k ? 'L' : 'M'}${fx(a[k]).toFixed(1)} ${fy(a[k + 1]).toFixed(1)}`; return d + 'Z'; }).join('');

function vistaGeral(w, h) {
  const ys = Object.values(M.praias).map(p => p.y), sul = Math.min(...ys), norte = Math.max(...ys), oeste = Math.min(...Object.values(M.praias).map(p => p.x));
  const cel = w < 900, topo = cel ? 100 : 92, base = cel ? 360 : 552, k = (base - topo) / (norte - sul);
  const x0 = oeste - (cel ? 98 : w * .2) / k, y1 = norte + topo / k;
  return { x0, x1: x0 + w / k, y1, y0: y1 - h / k, k };
}

function desenhaMar() {
  const c = $('topo'), w = c.clientWidth, h = c.clientHeight, v = vistaGeral(w, h), fx = x => (x - v.x0) * v.k, fy = y => (v.y1 - y) * v.k;
  const s = $('terra'); s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.replaceChildren(sv('path', { d: caminho(M.regiao.terra, fx, fy), fill: 'var(--terra)', stroke: 'var(--areia)', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }));
  const caixa = $('pinos'); caixa.replaceChildren();
  for (const p of P.praias) {
    const m = M.praias[p.id], x = fx(m.x), y = fy(m.y), nota = p.nota[idx()], esq = x > 150;
    const b = el('button', { type: 'button', class: `pino${esq ? ' esq' : ''}`, 'aria-pressed': p.id === estado.praia, 'aria-label': `${p.nome}, ${estado.hora}h: ${nota == null ? 'sem nota' : `nota ${n1(nota)}, ${rotulo(nota).toLowerCase()}`}` },
      el('i', { class: nota == null ? '' : `n${classe(nota)}` }, nota == null ? '–' : n1(nota)), p.nome);
    b.style.top = `${y - 16}px`;
    if (esq) b.style.right = `${w - x + 11}px`; else b.style.left = `${x + 11}px`;
    b.onclick = () => muda({ praia: p.id });
    const o = el('span', { class: 'ponto' }); o.style.left = `${x}px`; o.style.top = `${y}px`;
    caixa.append(o, b);
  }
  marGrande.mostra(v, cores());
}

function sinais() {
  const p = praia(), i = idx(), t = trensDaHora(p, i)[0], l = [];
  if (t) l.push(el('li', {}, seta(t.dir + 180), `Swell ${rumo(t.dir)}, ${Math.round(t.tp)} s`));
  if (p.kmh[i] != null) l.push(el('li', {}, seta(p.vdir[i] + 180), `Vento ${rumo(p.vdir[i])}, ${p.kmh[i]} km/h`));
  $('sinais').replaceChildren(...l);
}

function fala() {
  const p = praia(), D = P.dias[estado.dia], j = p.dias[estado.dia], q = quando(estado.dia);
  $('manchete').textContent = !j ? `${q} ainda sem previsão` : D.melhor === p.id ? D.manchete.replace('{quando}', q) : `${p.nome} ${q.toLowerCase()}: ${j.rotulo.toLowerCase()}, ${horario(j)}`;
  $('frase').textContent = j ? j.texto : '';
  $('hora').value = estado.hora;
  $('hora-txt').textContent = `${estado.hora}h`;
  $('hora').setAttribute('aria-valuetext', `${estado.hora} horas`);
  const partes = []; // trilho pintado com a nota de cada hora
  for (let h = PRIMEIRA; h <= ULTIMA; h++) { const n = p.nota[idx(h)], a = 100 * (h - PRIMEIRA) / (ULTIMA - PRIMEIRA + 1), b = 100 * (h - PRIMEIRA + 1) / (ULTIMA - PRIMEIRA + 1), c = n == null ? '#ffffff55' : `var(--n${classe(n)})`; partes.push(`${c} ${a}% ${b}%`); }
  $('hora').style.setProperty('--trilho', `linear-gradient(to right, ${partes.join(', ')})`);
}

function semana() {
  const dias = P.dias.map((D, d) => [D, d]).filter(([, d]) => d >= P.hoje);
  const cab = el('tr', {}, el('td'), ...dias.map(([D, d]) => el('th', { scope: 'col' }, d === P.hoje ? 'hoje' : D.semana.slice(0, 3), el('span', {}, String(+D.data.slice(8))))));
  const juntos = []; // dias seguidos com a mesma confiança viram um trecho só
  for (const [D] of dias) if (juntos.at(-1)?.[0] === D.confianca) juntos.at(-1)[1]++; else juntos.push([D.confianca, 1]);
  const corpo = P.praias.map(p => el('tr', {}, el('th', { scope: 'row' }, p.nome), ...dias.map(([D, d]) => {
    const j = p.dias[d];
    if (!j) return el('td', {}, '–');
    const b = el('button', { type: 'button', class: `n${classe(j.nota)}`, 'aria-pressed': p.id === estado.praia && d === estado.dia, 'aria-label': `${p.nome}, ${quando(d).toLowerCase()}, dia ${+D.data.slice(8)}: nota ${n1(j.nota)}, ${j.rotulo.toLowerCase()}, ${horario(j)}` }, n1(j.nota));
    b.onclick = () => muda({ praia: p.id, dia: d, hora: j.pico });
    return el('td', {}, b);
  })));
  $('semana').replaceChildren(el('thead', {}, cab), el('tbody', {}, ...corpo), el('tfoot', {}, el('tr', {}, el('th', { scope: 'row' }, 'Confiança'), ...juntos.map(([c, n]) => el('td', { colspan: n }, el('span', {}, c))))));
  $('legenda').replaceChildren(...ROTULOS.map(([l, r], k) => el('li', {}, el('i', { class: `n${k}` }), `${r} (${k === 0 ? 'até 2' : k === 5 ? '9 ou mais' : `${String(ROTULOS[k - 1][0]).replace('.', ',')} a ${String(l).replace('.', ',')}`})`)));
}

function leitura() {
  const p = praia(), i = idx(), nota = p.nota[i], z = P.mare.nivel[i], sobe = P.mare.nivel[Math.min(i + 1, P.mare.nivel.length - 1)] > z, c = $('leitura');
  if (nota == null) { c.replaceChildren(el('b', {}, `${estado.hora}h`), 'Sem previsão completa para esta hora'); return; }
  c.replaceChildren(el('b', {}, `${estado.hora}h: nota ${n1(nota)}, ${rotulo(nota).toLowerCase()}`),
    `${tamanho(p.hb[i])}, ${corpo(p.hb[i])}. Vento ${rumo(p.vdir[i])} ${LADO[P.ventos[p.vento[i]]]}, ${p.kmh[i]} km/h. Maré ${n1(z)} m, ${sobe ? 'enchendo' : 'secando'}.`);
}

function grafico() {
  const alvo = $('grafico'), W = alvo.clientWidth, p = praia(), d = estado.dia, no = P.nos[p.no], j = p.dias[d];
  const horas = Array.from({ length: ULTIMA - PRIMEIRA + 1 }, (_, k) => PRIMEIRA + k), e = 30, dirMar = 6, faixa = (W - e - dirMar) / horas.length, cx = h => e + (h - PRIMEIRA + .5) * faixa;
  const hOnda = 158, yOnda = 26, yVento = yOnda + hOnda + 34, yMare = yVento + 92, hMare = 84, H = yMare + hMare + 34;
  const vals = horas.flatMap(h => [p.hb[idx(h, d)], no.total[idx(h, d)]]).filter(v => v != null), topo = Math.max(1, Math.ceil((Math.max(...vals, 0) + .12) * 2) / 2), y = v => yOnda + hOnda * (1 - v / topo);
  const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': `Onda, vento e maré hora a hora em ${p.nome}. Os mesmos números estão na tabela abaixo.` });
  if (j) s.append(sv('rect', { x: cx(j.ini) - faixa / 2, y: yOnda - 4, width: (j.fim - j.ini + 1) * faixa, height: H - yOnda - 18, rx: 6, fill: 'var(--forte)', opacity: .1 }));
  const mira = sv('line', { class: 'mira', y1: yOnda - 4, y2: H - 20 }); s.append(mira);
  s.append(sv('text', { x: 0, y: 13, class: 'titulo' }, 'Onda na praia (barra) e no mar aberto (linha), m'));
  for (let v = 0; v <= topo + .01; v += .5) s.append(sv('line', { x1: e, x2: W, y1: y(v), y2: y(v), class: 'grade' }), sv('text', { x: e - 7, y: y(v) + 4.5, 'text-anchor': 'end' }, v ? n1(v) : '0'));
  const larg = Math.min(24, faixa - 3);
  for (const h of horas) {
    const i = idx(h, d), v = p.hb[i], nota = p.nota[i];
    if (v == null) continue;
    const x = cx(h) - larg / 2, a = Math.max(2, y(0) - y(v)), r = Math.min(4, a);
    s.append(sv('path', { d: `M${x} ${y(0)}v${-(a - r)}q0 ${-r} ${r} ${-r}h${larg - 2 * r}q${r} 0 ${r} ${r}v${a - r}z`, fill: nota == null ? 'var(--linha)' : `var(--n${classe(nota)})` }));
  }
  const mar = horas.filter(h => no.total[idx(h, d)] != null);
  if (mar.length) {
    const linha = { points: mar.map(h => `${cx(h).toFixed(1)},${y(no.total[idx(h, d)]).toFixed(1)}`).join(' '), fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
    s.append(sv('polyline', { ...linha, stroke: 'var(--rosado)', 'stroke-width': 6 }), sv('polyline', { ...linha, stroke: 'var(--tinta2)', 'stroke-width': 2 }));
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
  const base = `${P.dias[d].data}T00:00`, emH = t => (Date.parse(t + 'Z') - Date.parse(base + 'Z')) / 36e5, ex = P.mare.extremos.map(x => ({ ...x, h: emH(x.hora) })).filter(x => x.h > -9 && x.h < 33);
  const zs = P.mare.extremos.map(x => x.altura), zMin = Math.min(...zs, 0) - .05, zMax = Math.max(...zs) + .05, ym = z => yMare + 18 + (hMare - 36) * (1 - (z - zMin) / (zMax - zMin)), xm = h => e + (h - PRIMEIRA + .5) * faixa;
  const nivel = h => { const k = ex.findIndex(x => x.h > h); if (k < 1) return null; const a = ex[k - 1], b = ex[k]; return (a.altura + b.altura) / 2 + (a.altura - b.altura) / 2 * Math.cos(Math.PI * (h - a.h) / (b.h - a.h)); };
  const pts = []; for (let h = PRIMEIRA - .5; h <= ULTIMA + .5; h += .2) { const z = nivel(h); if (z != null) pts.push(`${xm(h).toFixed(1)},${ym(z).toFixed(1)}`); }
  s.append(sv('text', { x: 0, y: yMare - 4, class: 'titulo' }, 'Maré, m'));
  if (pts.length) s.append(sv('polygon', { points: `${e},${yMare + hMare} ${pts.join(' ')} ${W - dirMar},${yMare + hMare}`, fill: 'var(--mare)', opacity: .12 }), sv('polyline', { points: pts.join(' '), fill: 'none', stroke: 'var(--mare)', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  for (const x of ex) if (x.h >= PRIMEIRA - .5 && x.h <= ULTIMA + .5) {
    const X = xm(x.h), a = X < e + 42 ? 'start' : X > W - 46 ? 'end' : 'middle', rot = `${x.hora.slice(11).replace(':', 'h').replace(/^0/, '')}, ${n1(x.altura)} m`;
    s.append(sv('circle', { cx: X, cy: ym(x.altura), r: 4.5, fill: 'var(--mare)', stroke: 'var(--rosado)', 'stroke-width': 2 }), sv('text', { x: a === 'start' ? Math.max(X - 6, e) : a === 'end' ? Math.min(X + 6, W) : X, y: x.tipo === 'alta' ? ym(x.altura) - 9 : ym(x.altura) + 19, 'text-anchor': a }, rot));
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
    linhas.push(el('tr', { 'aria-current': h === estado.hora ? 'true' : null }, el('th', { scope: 'row' }, `${h}h`), ...[p.nota[i] == null ? '–' : n1(p.nota[i]), tamanho(p.hb[i]), `${rumo(p.dir[i])}, ${n1(p.tpd[i])} s`, no.total[i] == null ? '–' : `${n1(no.total[i])} m`, p.kmh[i] == null ? '–' : `${rumo(p.vdir[i])}, ${p.kmh[i]} km/h, ${FAIXA_VENTO[P.ventos[p.vento[i]]]}`, `${n1(P.mare.nivel[i])} m`].map(t => el('td', {}, t))));
  }
  $('tabela').replaceChildren(el('thead', {}, el('tr', {}, ...['Hora', 'Nota', 'Onda na praia', 'Ondulação', 'Mar aberto', 'Vento', 'Maré'].map(t => el('th', { scope: 'col' }, t)))), el('tbody', {}, ...linhas));
}

function perto() {
  const p = praia(), m = M.praias[p.id], i = idx(), S = $('mar-perto').clientWidth || 400, v = { x0: m.vx - m.meia, x1: m.vx + m.meia, y0: m.vy - m.meia, y1: m.vy + m.meia }, k = S / (2 * m.meia), fx = x => (x - v.x0) * k, fy = y => (v.y1 - y) * k;
  if (marPerto?.id !== p.id) { marPerto = marPerto || {}; marPerto.id = p.id; marPerto.mar = marPerto.mar ? marPerto.mar.troca(m.fundo) : new Mar($('mar-perto'), m.fundo, undefined, 18); marPerto.trens = ''; }
  const trens = trensDaHora(p, i), chave = JSON.stringify(trens.slice(0, 2)), s = $('terra-perto');
  marPerto.mar.mostra(v, cores());
  if (chave !== marPerto.trens) { marPerto.trens = chave; marPerto.mar.ondula(trens); }
  s.setAttribute('viewBox', `0 0 ${S} ${S}`);
  let areia = ''; for (let a = 0; a < m.areia.length; a += 2) areia += `${a ? 'L' : 'M'}${fx(m.areia[a]).toFixed(1)} ${fy(m.areia[a + 1]).toFixed(1)}`;
  s.replaceChildren(sv('path', { d: caminho(m.terra, fx, fy), fill: 'var(--terra)', stroke: 'var(--areia)', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }), sv('path', { d: areia, fill: 'none', stroke: 'var(--areia)', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  const bx = fx(m.x), by = fy(m.y);
  if (p.kmh[i] != null) { // três flechas atravessando a praia no rumo do vento
    const a = (p.vdir[i] + 180) * Math.PI / 180, ux = Math.sin(a), uy = -Math.cos(a), g = 16 + Math.min(34, p.kmh[i]) * .9;
    for (const o of [-34, 0, 34]) {
      const x = bx - uy * o, y = by + ux * o, d = `M${x - ux * g} ${y - uy * g}L${x + ux * g} ${y + uy * g}M${x + ux * (g - 9) - uy * 7} ${y + uy * (g - 9) + ux * 7}L${x + ux * g} ${y + uy * g}L${x + ux * (g - 9) + uy * 7} ${y + uy * (g - 9) - ux * 7}`;
      s.append(sv('path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }), sv('path', { d, fill: 'none', stroke: '#c4165f', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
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
    const tipo = P.ventos[p.vento[i]], z = P.mare.nivel[i], q = Object.fromEntries(Object.entries(p.partes).map(([k, v]) => [k, v[i]]));
    const frases = {
      tamanho: ['Tamanho', `${tamanho(hb)}, ${corpo(hb)} nas séries`],
      periodo: ['Período médio', `${Math.round(tp)} s, ${tp < 7 ? 'curto: onda sem força' : tp < 9.5 ? 'o comum daqui' : tp < 11.5 ? 'bom para esta costa' : 'longo: onda com força'}`],
      vento: ['Vento', `${p.kmh[i]} km/h, ${LADO[tipo]}`],
      mare: ['Maré', `${n1(z)} m, ${P.mare.nivel[Math.min(i + 1, P.mare.nivel.length - 1)] > z ? 'enchendo' : 'secando'}`],
    };
    poe($('porque'), ...Object.entries(q).filter(([, v]) => v != null).map(([k, v]) => { const b = el('i'); b.style.width = `${100 * v / p.maximo[k]}%`; return el('div', { class: 'parcela' }, el('b', {}, frases[k][0]), el('span', {}, `${n1(v)} de ${n1(p.maximo[k]).replace(',0', '')}`), el('div', { class: 'barra' }, b), el('small', {}, frases[k][1])); }),
      p.teto[i] ? el('p', { class: 'aviso' }, `A soma daria mais, mas a nota para aqui: ${p.teto[i]}.`) : null);
  } else $('porque').replaceChildren(el('p', {}, 'Falta vento ou onda para esta hora.'));
  const t = P.nos[p.no].trens.map((s, j) => s[i] && { h: s[i][0], tp: s[i][1], dir: s[i][2], hb: p.chega[j][i] || 0, vaga: j === 2 }).filter(Boolean).filter(x => x.h >= .05).sort((a, b) => b.hb - a.hb);
  poe($('trens'), ...t.map(x => el('div', { class: 'trem' }, seta(x.dir + 180), el('b', {}, `${x.vaga ? 'Vaga do vento' : 'Ondulação'} de ${rumo(x.dir)}, ${Math.round(x.tp)} s`), el('span', {}, x.hb < .12 ? `${n1(x.h)} m lá fora, só mexe o mar` : `${n1(x.h)} m lá fora, quebra com ${n1(x.hb)} m`))), t.length ? null : el('p', {}, 'Sem dado para esta hora.'));
  const j = p.dias[estado.dia], mes = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(P.dias[estado.dia].data + 'T12:00Z'));
  poe($('lugar'), el('p', {}, p.sobre), p.mare ? el('p', {}, p.mare) : null, j ? el('p', {}, `O maior mar do dia passa ${j.percentil}% dos dias de ${mes} aqui, desde ${P.clima.de.slice(0, 4)}.`) : null, el('p', { class: 'menor' }, p.certeza),
    p.camera ? el('p', {}, el('a', { href: p.camera, rel: 'noopener' }, 'Ver a câmera ao vivo no OndasOnline')) : null);
}

function cabeca() {
  const p = praia(), j = p.dias[estado.dia], D = P.dias[estado.dia];
  $('t-praia').textContent = `${p.nome}, ${quando(estado.dia).toLowerCase()} ${+D.data.slice(8)}`;
  $('resumo').textContent = j ? `Melhor janela ${horario(j)}, nota ${n1(j.nota)} (${j.rotulo.toLowerCase()}). ${j.vento_dia} Sol das ${relogio(D.nasce)} às ${relogio(D.poe)}${D.sizigia ? `, lua ${D.fase}: maré de amplitude maior` : ''}.` : 'Sem previsão para este dia.';
  $('contar').href = `https://github.com/diego-gallina/surfcast/issues/new?${new URLSearchParams({ template: 'sessao.yml', title: `${p.nome}, ${D.data}`, praia: p.nome, quando: `${D.data}, ${estado.hora}h`, previsto: p.nota[idx()] == null ? '' : `nota ${n1(p.nota[idx()])}, ${tamanho(p.hb[idx()])}, ${rumo(p.dir[idx()])} ${n1(p.tpd[idx()])} s, vento ${rumo(p.vdir[idx()])} ${p.kmh[idx()]} km/h` })}`;
}

function muda(novo) {
  const antes = { ...estado }; Object.assign(estado, novo);
  if (novo.praia && novo.hora == null && novo.praia !== antes.praia) { const j = praia().dias[estado.dia]; if (j) estado.hora = j.pico; }
  if (novo.praia && location.hash !== `#${estado.praia}`) try { history.replaceState(null, '', `#${estado.praia}`); } catch { /* dentro de um quadro isolado o endereço não muda */ }
  const outraPraia = antes.praia !== estado.praia, outroDia = antes.dia !== estado.dia;
  marGrande.ondula(trensDaHora(praia(), idx()));
  desenhaMar(); sinais(); fala(); leitura(); detalhes(); perto(); cabeca();
  if (outraPraia || outroDia) { semana(); grafico(); } else grafico.mira?.();
  tabela();
}

function avisos() {
  const g = new Date(P.gerado_em), horas = (Date.now() - g) / 36e5, f = o => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o }).format(g);
  $('quando').textContent = `Previsão calculada em ${f({ day: 'numeric', month: 'long' })}, às ${f({ hour: '2-digit', minute: '2-digit' }).replace(':', 'h')}.${P.vento.velho || P.ondas.velho ? ' Uma das fontes não respondeu nesta rodada, e parte dos dados é da busca anterior.' : ''}`;
  $('fonte-vento').textContent = P.vento.fonte;
  if (horas > 40) document.querySelector('main').prepend(el('p', { class: 'erro' }, `Atenção: a última atualização foi há ${Math.floor(horas / 24)} ${horas < 48 ? 'dia' : 'dias'}. Os números podem estar velhos.`));
}

async function começa() {
  [P, M] = await Promise.all(['dados/previsao.json', 'dados/mapa.json'].map(u => fetch(u, { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(`${u}: ${r.status}`); return r.json(); })));
  const a = agoraES(); P.hoje = Math.max(0, P.dias.findIndex(D => D.data === a.data));
  const nota = d => Math.max(...P.praias.map(p => p.dias[d]?.nota ?? -1));
  estado.dia = P.hoje;
  const m = P.praias.find(p => p.id === P.dias[P.hoje].melhor), j = m?.dias[P.hoje];
  if (j && a.data === P.dias[P.hoje].data && a.hora > j.fim && P.dias[P.hoje + 1] && nota(P.hoje + 1) >= 0) estado.dia = P.hoje + 1; // a janela de hoje já passou
  const pedida = location.hash.slice(1);
  estado.praia = P.praias.some(p => p.id === pedida) ? pedida : P.dias[estado.dia].melhor || P.praias[0].id;
  estado.hora = praia().dias[estado.dia]?.pico ?? 8;
  marGrande = new Mar($('mar'), M.regiao.fundo, { o: 40, l: 130, s: 30, n: 18 });
  $('hora').oninput = e => muda({ hora: +e.target.value });
  $('antes').onclick = () => muda({ hora: Math.max(PRIMEIRA, estado.hora - 1) });
  $('depois').onclick = () => muda({ hora: Math.min(ULTIMA, estado.hora + 1) });
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h !== estado.praia && P.praias.some(p => p.id === h)) muda({ praia: h }); });
  semana(); avisos(); muda({}); grafico();
  let larg = innerWidth; const refaz = () => { desenhaMar(); grafico(); perto(); };
  new ResizeObserver(() => { if (innerWidth !== larg || $('grafico').clientWidth !== refaz.w) { larg = innerWidth; refaz.w = $('grafico').clientWidth; refaz(); } }).observe($('grafico'));
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refaz);
  new MutationObserver(refaz).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

começa().catch(e => { console.error(e); $('manchete').textContent = 'Não deu para carregar a previsão'; $('frase').textContent = 'Verifique a conexão e abra de novo.'; });
