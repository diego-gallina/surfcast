// Abre sempre claro; quem prefere escuro escolhe uma vez e ele lembra. Roda antes de pintar a página.
try {
  const t = localStorage.getItem('cores'); if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t;
  if (localStorage.getItem('paleta') === 'neon') document.documentElement.dataset.paleta = 'neon';
} catch { /* sem memória, fica claro */ }
