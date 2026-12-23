// A nota pública continua a mesma. O perfil só filtra e ordena as horas da previsão.
const limite = { inicio: 1.1, meio: 1.65 };
const faixa = { leve: [.3, 1.1], media: [1.1, 1.65], grande: [1.65, Infinity] };
const prancha = { long: [.3, 1.1], fun: [.5, 1.45], curta: [.75, Infinity] };
const cabe = (h, [min, max]) => h >= min && h < max;
const minutos = hora => {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
};

export function sugira(P, dia, regiao, perfil, guardadas, hora) {
  const grupos = new Map(P.regioes.map(g => [g.id, g]));
  const [min, max] = faixa[perfil.tipo] || [.3, Infinity];
  const teto = Math.min(max, limite[perfil.nivel] ?? Infinity);
  const preferida = prancha[perfil.prancha];
  if (min >= teto) return { aviso: 'Esse tamanho passa do limite do nível escolhido.' };
  if (perfil.onde === 'minhas' && !guardadas.length) return { aviso: 'Guarde uma praia pra comparar por aqui.' };
  const opcoes = [];
  for (const p of P.praias) {
    const g = grupos.get(p.regiao), sol = g?.dias[dia];
    if (!sol?.nasce || !sol.poe || g.uf !== regiao.uf || !p.dias[dia]) continue;
    if (perfil.onde === 'regiao' && p.regiao !== regiao.id) continue;
    if (perfil.onde === 'minhas' && !guardadas.includes(p.id)) continue;
    // Mesma faixa de luz da previsão, sem sugerir horários que já passaram.
    const inicio = Math.max(P.primeira, Math.ceil((minutos(sol.nasce) - 35) / 60), dia === P.hoje ? hora : 0);
    const fim = Math.min(P.ultima, Math.floor((minutos(sol.poe) - 15) / 60));
    for (let h = inicio; h <= fim; h++) {
      const i = dia * (P.ultima - P.primeira + 1) + h - P.primeira;
      const hb = p.hb?.[i], nota = p.nota?.[i], vento = p.kmh?.[i];
      if (![hb, nota, vento].every(Number.isFinite) || !cabe(hb, [min, teto])) continue;
      if (perfil.nivel === 'inicio' && vento > 15) continue;
      opcoes.push({ p, h, hb, nota, vento, combina: !!preferida && cabe(hb, preferida) });
    }
  }
  if (!opcoes.length) return { aviso: 'Sem hora com esse perfil por aqui. Tente outro dia ou ajuste os filtros.' };
  const melhor = Math.max(...opcoes.map(o => o.nota));
  // Entre horas quase empatadas, a prancha desempata. Não muda a nota exibida.
  return opcoes.filter(o => melhor - o.nota <= .500001)
    .sort((a,b) => b.combina - a.combina || b.nota - a.nota || a.vento - b.vento || a.h - b.h)[0];
}

// Histórico só das janelas consultadas neste navegador, nunca da hora movida no controle.
export function consulta(praia, data, gerado, j) {
  if (!j || ![j.nota, j.hb, j.kmh, j.pico, Date.parse(gerado)].every(Number.isFinite)) return null;
  return { praia, data, gerado, nota:j.nota, hb:j.hb, vento:Math.round(j.kmh), pico:j.pico };
}

export function mudanca(a, b) {
  if (!a || !b || a.praia !== b.praia || a.data !== b.data || !(Date.parse(a.gerado) < Date.parse(b.gerado))) return '';
  if (![a, b].every(x => [x.nota,x.hb,x.pico,x.vento].every(Number.isFinite))) return '';
  const dec = x => x.toFixed(1).replace('.', ',');
  const dif = [];
  if (Math.abs(a.nota - b.nota) >= .999999) dif.push('nota de '+dec(a.nota)+' pra '+dec(b.nota));
  if (Math.abs(a.pico - b.pico) >= 2) dif.push('melhor hora de '+a.pico+'h pra '+b.pico+'h');
  if (Math.abs(a.hb - b.hb) >= .299999) dif.push('série de '+dec(a.hb)+' pra '+dec(b.hb)+' m');
  if (Math.abs(a.vento - b.vento) >= 8) dif.push('vento de '+a.vento+' pra '+b.vento+' km/h');
  return dif.slice(0, 2).join(' · ');
}

// Sem a data local, não rotule a primeira coluna antiga como “hoje”.
export function datas(dias, data, escolhida) {
  const hoje = dias.findIndex(d => d.data === data);
  if (hoje < 0) return null;
  return { hoje, dia: Math.max(hoje, dias.findIndex(d => d.data === escolhida)) };
}
