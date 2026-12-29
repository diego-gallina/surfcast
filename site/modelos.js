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

export function mixES(pico, i, uf) {
  const cm = pico.mix_es_cm?.[i];
  if (uf !== 'ES' || pico.fonte_ondas || !Number.isInteger(cm) || cm < 0 || cm >= 900 || pico.hb?.[i] !== cm/100) return null;
  return cm/100;
}

export function mostraModelos(painel, pico, i, hora, uf) {
  const r = resumo(pico.modelos_cm, i);
  const mix = mixES(pico, i, uf);
  painel.hidden = !r && mix == null;
  if (painel.hidden) { painel.open = false; return; }
  painel.querySelector('summary').textContent = r?.frase || 'Como a gente calcula o Mix ES';
  const linhas = r?.linhas || [];
  const teto = Math.max(.3, ...linhas.map(x => x.h));
  const ficha = linhas.map(x => {
    const barra = el('i');
    barra.style.width = (100*x.h/teto)+'%';
    return el('div', {class:'linha-modelo'}, el('b', {}, x.nome), el('div', {class:'medida'}, barra),
      el('span', {}, n1(x.h,2)+' m'));
  });
  poe(painel.querySelector('div'),
    mix == null ? null : el('b', {}, 'Mix ES · série de '+n1(mix,2)+' m às '+hora+'h'),
    mix == null ? null : el('p', {}, 'A nota usa 50% MFWAM, 30% GFS e 20% ECMWF na altura em mar aberto. Depois entram o fundo e a direção do pico.'),
    r ? el('p', {}, mix == null ? 'Série na quebra às '+hora+'h' : 'Pra comparar na quebra') : null, ...ficha,
    r ? el('b', {}, 'Média '+n1(r.media,2)+' m'+(r.mediana == null ? '' : ' · Mediana '+n1(r.mediana,2)+' m')) : null,
    r?.mix == null ? null : el('p', {}, 'Em teste · 80% MFWAM + 20% GFS dão '+n1(r.mix,2)+' m.'),
    mix == null ? el('p', {}, (uf === 'ES' ? 'Mix ES indisponível nessa hora. ' : '')+'A nota usa '+
      (pico.fonte_ondas || 'o MFWAM')+'. Veja o placar em Relatos.') : null);
}

export function placarES(m) {
  const dias = m?.dias || 0;
  const r = m?.resultados;
  if (dias < 10 || !r) return el('p', {}, 'Mix ES × MFWAM · '+dias+'/10 dias com relatos pra comparar a nova previsão com a anterior.');
  return el('section', {class:'placar-modelos'}, el('h3', {}, 'Mix ES × MFWAM'),
    el('p', {}, 'Os mesmos '+m.n+' relatos em '+dias+' dias. Menor erro em faixas é melhor.'),
    ...['mix_es','mfwam'].sort((a,b) => r[a].erro-r[b].erro).map(k => el('div', {},
      el('b', {}, k === 'mix_es' ? 'Mix ES' : 'MFWAM'), el('span', {}, r[k].iguais+'/'+m.n+' na faixa'),
      el('span', {}, n1(r[k].erro,2)))),
    el('p', {}, 'Cada dia pesa igual. Essa dupla também conta nos dias sem GWAM.'));
}

export function placarModelos(m) {
  const dias = m?.dias || 0;
  if (dias < 10 || !m.resultados) return el('p', {}, 'Placar geral · '+dias+'/10 dias com relatos e os três modelos nos últimos 90 dias.');
  const linhas = Object.keys(NOMES).filter(k => Number.isFinite(m.resultados[k]?.erro))
    .sort((a,b) => m.resultados[a].erro - m.resultados[b].erro);
  return el('section', {class:'placar-modelos'}, el('h3', {}, 'Quem chegou mais perto'),
    el('p', {}, m.n+' relatos nos mesmos horários, em '+dias+' dias.'),
    ...linhas.map(k => el('div', {}, el('b', {}, NOMES[k]), el('span', {}, m.resultados[k].iguais+'/'+m.n+' na faixa'),
      el('span', {}, n1(m.resultados[k].erro,2)))),
    el('p', {}, 'O último número é o erro médio em faixas. De joelho pra cintura é uma faixa. Menor é melhor. Cada dia pesa igual.'),
    el('p', {}, 'O mix junta 80% de MFWAM e 20% de GFS. A média e a mediana usam os três modelos.'));
}
