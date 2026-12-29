import { corpo, el, n1, poe } from './pecas.js';

const NOMES = { mfwam:'MFWAM', gfs:'GFS Wave', gwam:'GWAM', media:'Média', mediana:'Mediana', mix:'Mix 80/20' };

export function resumo(cm, i) {
  const linhas = ['mfwam', 'gfs', 'gwam'].filter(k => Number.isInteger(cm?.[k]?.[i]) && cm[k][i] >= 0 && cm[k][i] < 900)
    .map(k => ({ nome:NOMES[k], h:cm[k][i]/100, faixa:corpo(cm[k][i]/100) }));
  if (linhas.length < 2) return null;
  const n = linhas.length, alturas = linhas.map(x => x.h).sort((a,b) => a-b);
  const media = alturas.reduce((a,b) => a+b,0)/n;
  const grupos = new Map();
  for (const x of linhas) grupos.set(x.faixa, (grupos.get(x.faixa) || 0) + 1);
  const [faixa, votos] = [...grupos].sort((a,b) => b[1]-a[1])[0];
  const frase = votos > 1 ? (votos === n ? n + ' modelos' : '2 de 3') + ' dão série ' + faixa :
    'Modelos divididos · ' + n1(alturas[0],2) + ' a ' + n1(alturas[n-1],2) + ' m';
  const mix = n === 3 ? Math.round((4*cm.mfwam[i]+cm.gfs[i])/5) / 100 : null;
  return { linhas, frase, media, mediana:n === 3 ? alturas[1] : null, mix };
}

export function mostraModelos(painel, pico, i, hora) {
  const r = resumo(pico.modelos_cm, i);
  painel.hidden = !r;
  if (!r) { painel.open = false; return; }
  painel.querySelector('summary').textContent = r.frase;
  const teto = Math.max(.3, ...r.linhas.map(x => x.h));
  const ficha = r.linhas.map(x => {
    const barra = el('i');
    barra.style.width = (100*x.h/teto)+'%';
    return el('div', {class:'linha-modelo'}, el('b', {}, x.nome), el('div', {class:'medida'}, barra),
      el('span', {}, n1(x.h,2)+' m'));
  });
  poe(painel.querySelector('div'), el('p', {}, 'Série na quebra às '+hora+'h'), ...ficha,
    el('b', {}, 'Média '+n1(r.media,2)+' m'+(r.mediana == null ? '' : ' · Mediana '+n1(r.mediana,2)+' m')),
    r.mix == null ? null : el('p', {}, 'Em teste · 80% MFWAM + 20% GFS dão '+n1(r.mix,2)+' m.'),
    el('p', {}, 'A conta considera o fundo e a direção da praia. A nota usa '+
      (pico.fonte_ondas || 'o MFWAM')+'. Veja o placar em Relatos.'));
}

export function placarModelos(m) {
  const dias = m?.dias || 0;
  if (dias < 10 || !m.resultados) return el('p', {}, dias+'/10 dias com relatos e os três modelos nos últimos 90 dias. Com dez dias já dá pra comparar aqui.');
  const linhas = Object.keys(NOMES).filter(k => Number.isFinite(m.resultados[k]?.erro))
    .sort((a,b) => m.resultados[a].erro - m.resultados[b].erro);
  return el('section', {class:'placar-modelos'}, el('h3', {}, 'Quem chegou mais perto'),
    el('p', {}, m.n+' relatos nos mesmos horários, em '+dias+' dias.'),
    ...linhas.map(k => el('div', {}, el('b', {}, NOMES[k]), el('span', {}, m.resultados[k].iguais+'/'+m.n+' na faixa'),
      el('span', {}, n1(m.resultados[k].erro,2)))),
    el('p', {}, 'O último número é o erro médio em faixas. De joelho pra cintura é uma faixa. Menor é melhor. Cada dia pesa igual.'),
    el('p', {}, 'O mix junta 80% de MFWAM e 20% de GFS. A média e a mediana usam os três modelos.'));
}
