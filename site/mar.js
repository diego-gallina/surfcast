// O mar do mapa. Para cada trem de onda, calcula em que instante a crista chega a cada ponto
// (equação eikonal: a onda anda mais devagar no raso) e desenha as linhas de mesmo instante.
// É por isso que elas dobram nas pontas e entram nas enseadas como no mar de verdade.
// O espaço entre as cristas é ampliado; a forma e a direção, não.

const G = 9.81;

function profundidades(g) {
  const s = atob(g.z), z = new Float32Array(s.length);
  for (let i = 0; i < s.length; i++) z[i] = s.charCodeAt(i) / 5;
  return z;
}

// Estica a grade repetindo a borda, para cobrir telas largas.
export function estica(g, m) {
  const z = profundidades(g), nx = g.nx + m.o + m.l, ny = g.ny + m.s + m.n, f = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = Math.min(g.nx - 1, Math.max(0, i - m.o)), b = Math.min(g.ny - 1, Math.max(0, j - m.s));
    f[j * nx + i] = z[b * g.nx + a];
  }
  return { nx, ny, passo: g.passo, x0: g.x0 - m.o * g.passo, y0: g.y0 - m.s * g.passo, h: f };
}

// Velocidade da crista em m/s (Fenton e McKee, 1990).
export function veloz(T, h) {
  return G * T / (2 * Math.PI) * Math.tanh((2 * Math.PI * Math.sqrt(h / G) / T) ** 1.5) ** (2 / 3);
}

// Instante de chegada, em km de mar aberto percorridos, por varredura rápida (Zhao, 2005).
export function chegada(g, T, dir) {
  const { nx, ny, h, passo } = g, a = dir * Math.PI / 180, dx = -Math.sin(a), dy = -Math.cos(a);
  const c0 = veloz(T, 30), f = new Float32Array(nx * ny), t = new Float32Array(nx * ny).fill(1e9), fixo = new Uint8Array(nx * ny);
  for (let k = 0; k < f.length; k++) f[k] = h[k] > 0 ? passo * c0 / veloz(T, Math.max(0.5, h[k])) : 0;
  const borda = (i, j, entra) => {
    const k = j * nx + i;
    if (entra > 0.02 && h[k] > 9) { t[k] = (g.x0 + (i + .5) * passo) * dx + (g.y0 + (j + .5) * passo) * dy; fixo[k] = 1; }
  };
  for (let i = 0; i < nx; i++) { borda(i, 0, dy); borda(i, ny - 1, -dy); }
  for (let j = 0; j < ny; j++) { borda(0, j, dx); borda(nx - 1, j, -dx); }
  for (let v = 0, mudou = true; v < 24 && (mudou || v % 4); v++) {
    if (v % 4 === 0) mudou = false;
    const ix = v & 1, iy = v & 2;
    for (let q = 0; q < ny; q++) for (let p = 0; p < nx; p++) {
      const i = ix ? nx - 1 - p : p, j = iy ? ny - 1 - q : q, k = j * nx + i;
      if (!f[k] || fixo[k]) continue;
      const u = Math.min(i ? t[k - 1] : 1e9, i < nx - 1 ? t[k + 1] : 1e9), w = Math.min(j ? t[k - nx] : 1e9, j < ny - 1 ? t[k + nx] : 1e9);
      const d = Math.abs(u - w), n = d >= f[k] ? Math.min(u, w) + f[k] : (u + w + Math.sqrt(2 * f[k] * f[k] - d * d)) / 2;
      if (n < t[k] - 1e-4) { t[k] = n; mudou = true; }
    }
  }
  // preenche a beira da terra com a média dos vizinhos, para a linha chegar limpa até a areia
  for (let v = 0; v < 4; v++) {
    const c = t.slice();
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (c[k] < 1e8) continue;
      let s = 0, n = 0;
      for (const o of [-1, 1, -nx, nx, -nx - 1, -nx + 1, nx - 1, nx + 1]) if (c[k + o] < 1e8) { s += c[k + o]; n++; }
      if (n) t[k] = s / n;
    }
  }
  return t;
}

const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 uv; out vec4 cor;
uniform sampler2D campo; uniform ivec2 dim; uniform vec3 grade; uniform vec4 vista;
uniform vec2 passo, taxa, forca; uniform float tempo, prof;
uniform vec3 fundo, meio, raso, espuma;
vec4 le(vec2 q){
  vec2 g = (q - grade.xy) / grade.z - .5, i = floor(g), f = g - i;
  ivec2 a = clamp(ivec2(i), ivec2(0), dim - 1), b = clamp(ivec2(i) + 1, ivec2(0), dim - 1);
  return mix(mix(texelFetch(campo, a, 0), texelFetch(campo, ivec2(b.x, a.y), 0), f.x),
             mix(texelFetch(campo, ivec2(a.x, b.y), 0), texelFetch(campo, b, 0), f.x), f.y);
}
float crista(float c, float r, float cauda){
  float d = fwidth(c), f = fract(c - r), atras = 1. - f;
  float frente = 1. - smoothstep(0., 1.6 * d, f);
  float s = max(frente, exp(-atras / cauda)) ;
  return s * smoothstep(.55, .2, d);
}
float acaso(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float nuvem(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
  return mix(mix(acaso(i), acaso(i + vec2(1, 0)), f.x), mix(acaso(i + vec2(0, 1)), acaso(i + 1.), f.x), f.y); }
void main(){
  vec2 q = mix(vista.xy, vista.zw, uv);
  vec4 v = le(q);
  float f = smoothstep(0., 1., pow(clamp(v.b / prof, 0., 1.), .7));
  vec3 c = mix(mix(raso, meio, min(1., f * 2.)), fundo, max(0., f * 2. - 1.));
  // as séries: trechos da crista acendem e apagam, como no mar
  vec2 m = q / (passo.x * 5.);
  float serie = .4 + .75 * nuvem(m + tempo * .05), outra = nuvem(m * 1.3 + 7. - tempo * .04);
  float a = crista(v.r / passo.x, tempo * taxa.x, .13) * forca.x * serie;
  float b = crista(v.g / passo.y, tempo * taxa.y, .08) * forca.y * outra;
  cor = vec4(mix(c, espuma, clamp(a + b * (1. - a), 0., .95)), 1.);
}`;

export class Mar {
  // margens: quantas células repetir além da grade em cada lado {o, l, s, n}
  constructor(tela, fundo, margens = { o: 0, l: 0, s: 0, n: 0 }, prof = 26) {
    this.tela = tela; this.g = estica(fundo, margens); this.prof = prof;
    this.trens = []; this.campos = new Map(); this.visivel = false; this.t0 = performance.now(); this.congelado = 0;
    this.calmo = matchMedia('(prefers-reduced-motion: reduce)');
    this.gl = tela.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (this.gl) this.prepara(); else this.plano = tela.getContext('2d');
    new IntersectionObserver(e => { this.visivel = e.at(-1).isIntersecting; this.anda(); }).observe(tela);
    document.addEventListener('visibilitychange', () => this.anda());
    this.calmo.addEventListener('change', () => this.anda());
  }

  prepara() {
    const gl = this.gl, liga = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, liga(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, liga(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const l = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.u = n => gl.getUniformLocation(p, n);
  }

  // outro lugar, mesma tela
  troca(fundo, margens = { o: 0, l: 0, s: 0, n: 0 }) { this.g = estica(fundo, margens); this.campos.clear(); this.dados = null; return this; }

  // vista: retângulo em km {x0, y0, x1, y1}; cores: {raso, meio, fundo, espuma} em [r, g, b] de 0 a 1
  mostra(vista, cores) {
    this.vista = vista; this.cores = cores;
    const r = this.tela.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (this.tela.width !== w || this.tela.height !== h) { this.tela.width = w; this.tela.height = h; }
    this.kmPorPx = (vista.x1 - vista.x0) / Math.max(1, r.width);
    this.pinta(); this.anda();
  }

  // trens: até dois {tp, dir, h}; o maior primeiro
  ondula(trens) {
    this.trens = trens.slice(0, 2);
    const { nx, ny, h } = this.g, d = new Float32Array(nx * ny * 4);
    const cs = this.trens.map(t => {
      const chave = `${Math.round(t.tp)}|${Math.round(t.dir / 5) * 5}`;
      if (!this.campos.has(chave)) { if (this.campos.size > 40) this.campos.clear(); this.campos.set(chave, chegada(this.g, Math.round(t.tp), Math.round(t.dir / 5) * 5)); }
      return this.campos.get(chave);
    });
    for (let k = 0; k < nx * ny; k++) { d[4 * k] = cs[0] ? cs[0][k] : 0; d[4 * k + 1] = cs[1] ? cs[1][k] : 0; d[4 * k + 2] = h[k]; }
    this.dados = d;
    if (this.gl) { const gl = this.gl; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, nx, ny, 0, gl.RGBA, gl.FLOAT, d); }
    this.pinta();
  }

  ritmo() {
    const px = t => 13 + 1.7 * t.tp, um = { tp: 8 }, [a, b] = [this.trens[0] || um, this.trens[1] || um];
    const forca = t => t.h ? Math.min(.92, .34 + .5 * t.h) : 0;
    return { passo: [px(a) * this.kmPorPx, px(b) * this.kmPorPx], taxa: [2.6 / a.tp, 2.6 / b.tp], forca: [forca(this.trens[0] || {}), .4 * forca(this.trens[1] || {})] };
  }

  pinta() {
    if (!this.vista || !this.dados) return;
    const v = this.vista, c = this.cores, r = this.ritmo(), t = this.calmo.matches ? 0 : (performance.now() - this.t0) / 1000;
    if (!this.gl) return this.pintaPlano(r);
    const gl = this.gl, u = this.u;
    gl.viewport(0, 0, this.tela.width, this.tela.height);
    gl.uniform2i(u('dim'), this.g.nx, this.g.ny); gl.uniform3f(u('grade'), this.g.x0, this.g.y0, this.g.passo); gl.uniform4f(u('vista'), v.x0, v.y0, v.x1, v.y1);
    gl.uniform2f(u('passo'), ...r.passo); gl.uniform2f(u('taxa'), ...r.taxa); gl.uniform2f(u('forca'), ...r.forca);
    gl.uniform1f(u('tempo'), t); gl.uniform1f(u('prof'), this.prof);
    gl.uniform3f(u('fundo'), ...c.fundo); gl.uniform3f(u('meio'), ...c.meio); gl.uniform3f(u('raso'), ...c.raso); gl.uniform3f(u('espuma'), ...c.espuma);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Sem WebGL: um quadro parado, com a mesma conta, em meia resolução.
  pintaPlano(r) {
    const W = this.tela.width, H = this.tela.height, im = this.plano.createImageData(W, H), { nx, ny, x0, y0, passo } = this.g, v = this.vista, c = this.cores;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const gx = Math.min(nx - 1.001, Math.max(0, (v.x0 + (v.x1 - v.x0) * x / W - x0) / passo - .5)), gy = Math.min(ny - 1.001, Math.max(0, (v.y1 - (v.y1 - v.y0) * y / H - y0) / passo - .5));
      const i = gx | 0, j = gy | 0, a = gx - i, b = gy - j, k = 4 * (j * nx + i), d = this.dados;
      const le = o => (d[k + o] * (1 - a) + d[k + 4 + o] * a) * (1 - b) + (d[k + 4 * nx + o] * (1 - a) + d[k + 4 * nx + 4 + o] * a) * b;
      const f = (le(0) / r.passo[0]) % 1, e = Math.exp(-(1 - (f < 0 ? f + 1 : f)) / .1) * r.forca[0], q = Math.min(1, le(2) / this.prof) ** .7, o = 4 * (y * W + x);
      for (let s = 0; s < 3; s++) { const [de, ate, k] = q < .5 ? [c.raso, c.meio, q * 2] : [c.meio, c.fundo, q * 2 - 1], m = de[s] + (ate[s] - de[s]) * k; im.data[o + s] = 255 * (m + (c.espuma[s] - m) * e); }
      im.data[o + 3] = 255;
    }
    this.plano.putImageData(im, 0, 0);
  }

  anda() {
    if (this.rodando || !this.gl || !this.visivel || document.hidden || this.calmo.matches) return;
    this.rodando = true; let ultimo = 0;
    const quadro = t => {
      if (!this.visivel || document.hidden || this.calmo.matches) { this.rodando = false; return; }
      if (t - ultimo > 30) { ultimo = t; this.pinta(); }
      requestAnimationFrame(quadro);
    };
    requestAnimationFrame(quadro);
  }
}
