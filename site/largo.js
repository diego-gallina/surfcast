// Vetores de propagação em km. Interpolar seno e cosseno evita o salto 359° → 0°.
export function campoLargo(base, modelo, hora) {
  const { grade: { nx, ny, x0, y0, passo }, origem, fundura } = base;
  const n = nx * ny, z = atob(base.z), mascara = atob(base.mascara);
  const pontos = [];
  modelo.onde.forEach(([lat, lon], i) => {
    const dir = modelo.dir[hora]?.[i], h = modelo.h[hora]?.[i], tp = modelo.tp[hora]?.[i];
    if (!Number.isFinite(dir) || !(h > 0 && tp > 0)) return;
    const a = dir * Math.PI / 180;
    pontos.push({ x: (lon - origem[1]) * 111.195 * Math.cos(origem[0] * Math.PI / 180),
      y: (lat - origem[0]) * 111.195, dx: -Math.sin(a), dy: -Math.cos(a), h: h / 10, tp });
  });
  if (!pontos.length) return null;
  const media = chave => pontos.reduce((s, p) => s + p[chave], 0) / pontos.length;
  const mx = media('dx'), my = media('dy'), tp = media('tp');
  const dx = new Float64Array(n), dy = new Float64Array(n), fase = new Float64Array(n);
  const campo = new Float32Array(4 * n);
  for (let k = 0; k < n; k++) {
    const x = x0 + (k % nx + .5) * passo, y = y0 + (Math.floor(k / nx) + .5) * passo;
    let sx = 0, sy = 0, peso = 0, altura = 0, periodo = 0;
    for (const p of pontos) {
      const w = 1 / ((x - p.x) ** 2 + (y - p.y) ** 2 + 35 ** 2) ** 1.5;
      sx += w * p.dx; sy += w * p.dy; peso += w;
      altura += w * p.h; periodo += w * p.tp;
    }
    const escala = passo * tp * peso / periodo / Math.max(Math.hypot(sx, sy), .15 * peso);
    dx[k] = sx * escala; dy[k] = sy * escala;
    fase[k] = x * mx + y * my;
    campo[4*k+1] = altura / peso;
    campo[4*k+2] = fundura * (z.charCodeAt(k) / 255) ** 2;
    campo[4*k+3] = mascara.charCodeAt(k) / 255;
  }
  // Poisson com borda livre. Cada aresta contribui uma vez em cada sentido.
  const rhs = new Float64Array(n), grau = new Uint8Array(n);
  function aresta(i, j, v) {
    const d = .5 * (v[i] + v[j]);
    rhs[i] -= d; rhs[j] += d; grau[i]++; grau[j]++;
  }
  for (let k = 0; k < n; k++) {
    if (k % nx) aresta(k-1, k, dx);
    if (k >= nx) aresta(k-nx, k, dy);
  }
  for (let it = 0; it < 160; it++) {
    for (let k = 0; k < n; k++) {
      let s = rhs[k];
      if (k % nx) s += fase[k-1];
      if (k % nx !== nx-1) s += fase[k+1];
      if (k >= nx) s += fase[k-nx];
      if (k+nx < n) s += fase[k+nx];
      fase[k] += 1.92 * (s / grau[k] - fase[k]);
    }
  }
  for (let k = 0; k < n; k++) campo[4*k] = fase[k];
  return { campo, trens: [{ tp, h: media('h') }] };
}
