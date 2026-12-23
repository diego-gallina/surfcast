// Só a pessoa logada vê a retrospectiva. O placar público vem de outra consulta.
const plural = (n, um, varios) => n+' '+(n === 1 ? um : varios);

export function retrospectiva(sessoes) {
  if (!sessoes.length) return null;
  const dias = new Set(sessoes.map(r => r.data)).size;
  const picos = [...new Set(sessoes.map(r => r.praia))];
  const cedo = new Set(sessoes.filter(r => r.hora < 8).map(r => r.data)).size;
  const lisinha = sessoes.filter(r => r.agua === 'Lisinha').length;
  return {
    titulo: [plural(dias, 'dia', 'dias')+' no mar', plural(sessoes.length, 'sessão', 'sessões'), plural(picos.length, 'pico', 'picos')].join(' · '),
    picos,
    lembranca: [
      cedo ? 'Caiu antes das 8h em '+plural(cedo, 'dia', 'dias')+'.' : '',
      lisinha ? 'Água lisinha em '+plural(lisinha, 'sessão', 'sessões')+'.' : '',
    ].filter(Boolean).join(' '),
  };
}

export function balanco(pico, p) {
  const n = p?.n || 0;
  if (n < 10) return `${pico} · ${n}/10 relatos nos últimos 90 dias pra conferir a série.`;
  return `${pico} · A série bateu com a previsão da véspera em ${p.iguais} de ${n} relatos de ${plural(p.dias, 'dia', 'dias')} nos últimos 90 dias.`;
}
