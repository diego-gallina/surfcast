// Peças usadas por todo o site: criar elementos com segurança, ícones e texto em português.
export const $ = id => document.getElementById(id);
export const RUMOS = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
export const ROTULOS = [[2, 'Sem onda'], [4, 'Fraco'], [6, 'Dá pra brincar'], [7.5, 'Bom'], [9, 'Muito bom'], [10.1, 'Clássico']];
const CORPO = [[.3, 'quase lisa'], [.5, 'na canela'], [.75, 'no joelho'], [1.1, 'na cintura'], [1.45, 'no peito'], [1.65, 'no ombro'], [2, 'na cabeça'], [2.8, 'passando da cabeça'], [99, 'dobrando a cabeça']];

export const rumo = g => RUMOS[Math.floor(((g + 22.5) % 360) / 45)];
export const n1 = (x, c = 1) => x.toFixed(c).replace('.', ',');
export const classe = n => ROTULOS.findIndex(([l]) => n < l);
export const rotulo = n => ROTULOS[classe(n)][1];
export const corpo = h => CORPO.find(([l]) => h < l)[1];
export const tamanho = h => { const a = Math.round(6.3 * h) / 10, b = Math.round(10 * h) / 10; return b < .3 ? 'menos de 30 cm' : a === b ? `${n1(b)} m` : `${n1(a)} a ${n1(b)} m`; };
export const horario = j => j.ini === j.fim ? `às ${j.ini}h` : `das ${j.ini}h às ${j.fim}h`;
export const rapido = j => j.ini === j.fim ? `às ${j.ini}h` : `${j.ini}h às ${j.fim}h`;
export const relogio = t => t.replace(/^0/, '').replace(':00', 'h').replace(':', 'h');
export const maiuscula = s => s[0].toUpperCase() + s.slice(1);
export const angulo = (a, b) => Math.abs((a - b + 540) % 360 - 180);

// nada vindo dos dados entra como HTML: tudo vira texto
const monta = (e, attrs, filhos) => { for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v); e.append(...filhos.filter(f => f != null)); return e; };
export const el = (tag, attrs = {}, ...filhos) => monta(document.createElement(tag), attrs, filhos);
export const sv = (tag, attrs = {}, ...filhos) => monta(document.createElementNS('http://www.w3.org/2000/svg', tag), attrs, filhos);
// troca o conteúdo sem tirar o foco de quem navega por teclado
export function poe(alvo, ...filhos) {
  const k = alvo.contains(document.activeElement) && document.activeElement.dataset.k;
  alvo.replaceChildren(...filhos.filter(f => f != null));
  if (k) alvo.querySelector(`[data-k="${k}"]`)?.focus({ preventScroll: true });
}
export const botao = (attrs, aoTocar, ...filhos) => { const b = el('button', { type: 'button', ...attrs }, ...filhos); b.onclick = aoTocar; return b; };
export const seta = (graus, cor = 'currentColor') => sv('svg', { viewBox: '-12 -12 24 24', 'aria-hidden': 'true' }, sv('path', { d: 'M0 9V-8M-6 -2L0 -9L6 -2', fill: 'none', stroke: cor, 'stroke-width': 2.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', transform: `rotate(${graus})` }));
const DESENHOS = {
  camera: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h9A1.5 1.5 0 0 1 15 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 3 16.5ZM15 10.5l5-3v9l-5-3',
  sai: 'M9 6H6.5A1.5 1.5 0 0 0 5 7.5v10A1.5 1.5 0 0 0 6.5 19h10a1.5 1.5 0 0 0 1.5-1.5V15M13 5h6v6M19 5l-8 8',
  sol: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  lua: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
  estrela: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8Z',
  manda: 'M4 12.5V18a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 18v-5.5M12 15V4M8 7.5L12 3.5l4 4',
  mapa: 'M12 21s6.5-6 6.5-11A6.5 6.5 0 0 0 5.5 10c0 5 6.5 11 6.5 11ZM12 12.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5Z',
  valeu: 'M8 11v8.5H5V11ZM8 11l3.5-7a2 2 0 0 1 2 2v3.5h4.6a1.8 1.8 0 0 1 1.8 2.2l-1.3 6a2 2 0 0 1-2 1.8H8',
};
export const icone = (nome, cheio) => sv('svg', { viewBox: '0 0 24 24', class: 'icone', 'aria-hidden': 'true' }, sv('path', { d: DESENHOS[nome], fill: cheio ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
export const guarda = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem memória, tudo bem */ } };
export const lembra = k => { try { return localStorage.getItem(k); } catch { return null; } };
export const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
