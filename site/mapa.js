// O mapa navegável. Embaixo, o OpenStreetMap (blocos do OpenFreeMap); por cima do mar, uma camada
// própria com as cristas e as setas do swell, calculadas pela mesma conta de refração do resto do site.
// Se os blocos não carregarem, sobra a costa daqui mesmo, e o mapa continua servindo.
import { campoLargo } from './largo.js';
import * as gl from './vendor/maplibre/maplibre-gl.mjs';
import { chegada, estica } from './mar.js';

const KM_LAT = 111.195;
const FONTE = ['Noto Sans Regular'], FORTE = ['Noto Sans Bold'];
const NOME = ['coalesce', ['get', 'name:pt'], ['get', 'name']];
const LIMITES = [[-51, -28], [-36, -15.5]];
const TEXTOS = {
  'NavigationControl.ZoomIn': 'Aproximar', 'NavigationControl.ZoomOut': 'Afastar', 'GeolocateControl.FindMyLocation': 'Onde estou',
  'GeolocateControl.LocationNotAvailable': 'Localização indisponível', 'FullscreenControl.Enter': 'Tela cheia', 'FullscreenControl.Exit': 'Sair da tela cheia', 'AttributionControl.ToggleAttribution': 'Créditos do mapa',
};

export function temMapa() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

// ---- o desenho do chão: poucas camadas, nas cores do site

// a linha da areia, sem o fechamento do polígono por dentro da terra
const beira = costa => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: costa.geometry.coordinates.map(([anel], i) => costa.properties.abertas.includes(i) ? anel.slice(0, -3) : anel) } });

function estilo(c, base, praias) {
  const z = (...p) => ['interpolate', ['linear'], ['zoom'], ...p], via = (id, classes, cor, larg, minzoom) => ({ id, type: 'line', source: 'ruas', 'source-layer': 'transportation', minzoom, filter: ['all', ['in', 'class', ...classes], ['!=', 'brunnel', 'tunnel']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cor, 'line-width': larg } });
  const nome = (id, filtro, tam, extra = {}, tinta = {}) => ({ id, type: 'symbol', source: 'ruas', 'source-layer': 'place', filter: filtro, layout: { 'text-field': NOME, 'text-font': FONTE, 'text-size': tam, 'text-max-width': 8, 'text-padding': 6, 'text-variable-anchor': ['right', 'bottom-right', 'top-right', 'bottom'], 'text-radial-offset': 1.6, ...extra }, paint: { 'text-color': c.nome, 'text-halo-color': c.terra, 'text-halo-width': 1.6, ...tinta } });
  return {
    version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      pinos: { type: 'geojson', data: { type: 'FeatureCollection', features: praias.map(p => ({
        type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { largura: 'M'.repeat(Math.ceil((48 + 7.5 * p.nome.length) / 14)) }
      })) } },
      ruas: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      costa: { type: 'geojson', data: base.costa }, beira: { type: 'geojson', data: beira(base.costa) }, longe: { type: 'geojson', data: base.longe },
      satelite: { type: 'raster', tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'], tileSize: 256, maxzoom: 14, attribution: '<a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> por EOX (contém dados Copernicus Sentinel modificados de 2016 e 2017)' },
    },
    layers: [
      { id: 'chao', type: 'background', paint: { 'background-color': c.terra } },
      { id: 'reserva', type: 'fill', source: 'longe', layout: { visibility: 'none' }, paint: { 'fill-color': c.terra } },
      { id: 'agua', type: 'fill', source: 'ruas', 'source-layer': 'water', paint: { 'fill-color': c.fundo, 'fill-antialias': false } },
      // aqui entra a camada das ondas
      { id: 'terra', type: 'fill', source: 'costa', paint: { 'fill-color': c.terra } },
      { id: 'mata', type: 'fill', source: 'ruas', 'source-layer': 'landcover', filter: ['in', 'class', 'wood', 'grass', 'wetland'], paint: { 'fill-color': c.mata, 'fill-opacity': z(6, .5, 11, .8) } },
      { id: 'cidade', type: 'fill', source: 'ruas', 'source-layer': 'landuse', filter: ['in', 'class', 'residential', 'suburb', 'neighbourhood'], paint: { 'fill-color': c.cidade, 'fill-opacity': z(9, .5, 13, .8) } },
      { id: 'agua-dentro', type: 'fill', source: 'ruas', 'source-layer': 'water', filter: ['!=', 'class', 'ocean'], paint: { 'fill-color': c.raso } },
      { id: 'rio', type: 'line', source: 'ruas', 'source-layer': 'waterway', minzoom: 9, paint: { 'line-color': c.raso, 'line-width': z(9, .6, 14, 2) } },
      { id: 'areia', type: 'fill', source: 'ruas', 'source-layer': 'landcover', filter: ['==', 'class', 'sand'], minzoom: 10, paint: { 'fill-color': c.areia } },
      { id: 'beira', type: 'line', source: 'beira', paint: { 'line-color': c.beira, 'line-width': z(6, .8, 10, 1.6, 14, 2.4) } },
      via('caminho', ['path', 'track'], c.rua, z(14, .5, 17, 2), 14), via('rua', ['minor', 'service'], c.rua, z(12.5, .5, 14, 1.8, 17, 7), 12.5),
      via('avenida', ['secondary', 'tertiary'], c.rua, z(9.5, .6, 12, 1.8, 16, 8), 9.5), via('rodovia', ['motorway', 'trunk', 'primary'], c.rodovia, z(6, .6, 10, 1.8, 14, 4.5, 17, 10), 6),
      { id: 'divisa', type: 'line', source: 'ruas', 'source-layer': 'boundary', filter: ['all', ['<=', 'admin_level', 4], ['!=', 'maritime', 1]], paint: { 'line-color': c.nome, 'line-opacity': .35, 'line-width': 1.2, 'line-dasharray': [3, 3] } },
      { id: 'foto', type: 'raster', source: 'satelite', layout: { visibility: 'none' }, paint: { 'raster-saturation': .12, 'raster-contrast': .06, 'raster-brightness-min': .05 } },
      { id: 'nome-rua', type: 'symbol', source: 'ruas', 'source-layer': 'transportation_name', minzoom: 13.5, layout: { 'symbol-placement': 'line', 'text-field': NOME, 'text-font': FONTE, 'text-size': 11.5 }, paint: { 'text-color': c.nome, 'text-halo-color': c.terra, 'text-halo-width': 1.4 } },
      nome('bairro', ['in', 'class', 'village', 'suburb', 'hamlet', 'neighbourhood', 'quarter'], z(10, 11, 15, 14), {}, { 'text-opacity': .85 }),
      nome('cidade-nome', ['==', 'class', 'town'], z(7, 11, 12, 15)), nome('capital', ['==', 'class', 'city'], z(5, 11.5, 11, 18), { 'text-font': FORTE }),
      nome('estado', ['==', 'class', 'state'], z(5, 11, 8, 14), { 'text-font': FORTE, 'text-transform': 'uppercase', 'text-letter-spacing': .12 }, { 'text-opacity': .5 }),
      // A última camada de símbolos tem prioridade na colisão. Reserva o retângulo
      // dos botões HTML, inclusive quando vários pinos se encostam em Vitória.
      { id: 'espaco-pinos', type: 'symbol', source: 'pinos', layout: {
        'text-field': ['get', 'largura'], 'text-font': FONTE, 'text-size': 17,
        'text-max-width': 20, 'text-padding': 11, 'text-offset': [0,-1.25],
        'text-allow-overlap': true, 'text-ignore-placement': false
      }, paint: { 'text-color': 'rgba(0,0,0,0.001)' } },
    ],
  };
}

// ---- a camada das ondas

const VERT = `#version 300 es
in vec2 a_merc, a_km; uniform mat4 u_mundo; out vec2 km;
void main(){ km = a_km; gl_Position = u_mundo * vec4(a_merc, 0., 1.); }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 km; out vec4 cor;
uniform sampler2D campo; uniform ivec2 dim; uniform vec3 grade; uniform vec4 dentro, pena, vaza; uniform vec2 faixa;
uniform vec4 passo; uniform vec2 mistura, taxa, forca; uniform float tempo, prof, so_linha, celula, opaco, kmpx, risco, vazao;
uniform float ampla, troca;
uniform int total;
uniform vec4 regioes[12];
uniform vec3 abismo, fundo, meio, raso, espuma, flecha;
vec4 le(vec2 q){
  vec2 g = (q - grade.xy) / grade.z - .5, i = floor(g), f = g - i;
  ivec2 a = clamp(ivec2(i), ivec2(0), dim - 1), b = clamp(ivec2(i) + 1, ivec2(0), dim - 1);
  return mix(mix(texelFetch(campo, a, 0), texelFetch(campo, ivec2(b.x, a.y), 0), f.x),
             mix(texelFetch(campo, ivec2(a.x, b.y), 0), texelFetch(campo, b, 0), f.x), f.y);
}
float acaso(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float nuvem(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
  return mix(mix(acaso(i), acaso(i + vec2(1, 0)), f.x), mix(acaso(i + vec2(0, 1)), acaso(i + 1.), f.x), f.y); }
float crista(float t, float p, float r, float cauda){
  float c = t / p, d = fwidth(c), f = fract(c - r), s = max(1. - smoothstep(0., 1.6 * d, f), exp(-(1. - f) / cauda));
  return s * smoothstep(.55, .2, d) * (.35 + .8 * nuvem(km / (p * 5.) + r * .03));
}
// a crista em dois espaçamentos, um o dobro do outro: o mapa aproxima e a passagem fica suave
float cristas(float t, vec2 p, float m, float r, float cauda){ return mix(crista(t, p.x, r, cauda), crista(t, p.y, r, cauda), m); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 u = p - a, v = b - a; return length(u - v * clamp(dot(u, v) / dot(v, v), 0., 1.)); }
// O mesmo recorte em km vale pra água e pro centro de cada seta.
float cobertura(vec2 q){
  vec2 a = smoothstep(dentro.xy - pena.xy, dentro.xy, q) * (1. - smoothstep(dentro.zw, dentro.zw + pena.zw, q));
  float peso = a.x*a.y * smoothstep(faixa.x - 3., faixa.x + 3., q.y) * (1. - smoothstep(faixa.y - 3., faixa.y + 3., q.y));
  if (ampla > .5) {
    peso *= le(q).a;
    if (troca > 0.) for (int i=0; i<total; ++i) {
      vec4 b = regioes[i];
      vec2 w = smoothstep(b.xy, b.xy+9., q) * (1.-smoothstep(b.zw-9., b.zw, q));
      peso *= 1. - troca*w.x*w.y;
    }
  }
  if (vazao > 0.) {
    vec2 w = smoothstep(vaza.xy, vaza.xy + 1.3, q) * (1. - smoothstep(vaza.zw - 1.3, vaza.zw, q));
    peso *= 1. - vazao * w.x * w.y;
  }
  return peso;
}
void main(){
  vec4 v = le(km);
  // A folha regional avança continente adentro. Profundidade zero é terra.
  if (v.b <= 0.) discard;
  float peso = cobertura(km), seta = 0.;
  float f = smoothstep(0., 1., pow(clamp(v.b / prof, 0., 1.), .7));
  vec3 c = mix(mix(raso, meio, min(1., f * 2.)), fundo, max(0., f * 2. - 1.));
  if (ampla > .5) c = mix(c, abismo, smoothstep(0., 1., sqrt(max(v.b - 40., 0.) / 4500.)));
  float l1 = cristas(v.r, passo.xy, mistura.x, tempo * taxa.x, .13) * forca.x, l2 = cristas(v.g, passo.zw, mistura.y, tempo * taxa.y, .08) * forca.y;
  float l = clamp(l1 + l2 * (1. - l1), 0., .95) * risco, s = 0., halo = 0.;
  // setas que andam junto com a onda, uma por célula da tela, apontadas pra onde ela vai
  if (ampla > .5) l *= clamp(.45 + .45*v.g, .45, 1.);
  if (forca.x > 0.) {
    vec2 id = floor(km / celula), m = (id + .5) * celula; float e = celula * .14, k = grade.z;
    vec2 g = vec2(le(m + vec2(k, 0)).r - le(m - vec2(k, 0)).r, le(m + vec2(0, k)).r - le(m - vec2(0, k)).r);
    float fundura = min(le(m).b, min(min(le(m + vec2(e, 0)).b, le(m - vec2(e, 0)).b), min(le(m + vec2(0, e)).b, le(m - vec2(0, e)).b)));
    if (mod(id.x + id.y, 2.) < .5 && fundura > 1.2 && length(g) > 0. && all(greaterThan(m, dentro.xy)) && all(lessThan(m, dentro.zw))) {
      seta = cobertura(m);
      vec2 d = normalize(g), n = vec2(-d.y, d.x); float fase = fract(tempo * .22 + acaso(id));
      vec2 w = km - m - d * (fase - .5) * celula * .47, x = vec2(dot(w, d), dot(w, n)) / e;
      float t = min(seg(x, vec2(-1.1, 0.), vec2(.9, 0.)), min(seg(x, vec2(.9, 0.), vec2(.25, .62)), seg(x, vec2(.9, 0.), vec2(.25, -.62)))), px = kmpx / e;
      float some = smoothstep(0., .22, fase) * (1. - smoothstep(.72, 1., fase));
      s = (1. - smoothstep(.17, .17 + 1.5 * px, t)) * some; halo = (1. - smoothstep(.3, .3 + 2.5 * px, t)) * some;
    }
  }
  float linha = l * peso * smoothstep(.4, 2.5, v.b);
  float marca = max(s, halo * .55) * seta;
  vec3 tinta = mix(fundo, flecha, s);
  float agua = so_linha > .5 ? 0. : (ampla > .5 ? v.a : peso) * smoothstep(0., .4, v.b);
  float alfa = mix(agua, 1., linha);
  vec3 rgb = mix(c * agua, espuma, linha);
  cor = vec4(mix(rgb, tinta, marca), mix(alfa, 1., marca)) * opaco;
}`;

class Ondas {
  constructor(dados, base) {
    Object.assign(this, { id: 'ondas', type: 'custom', renderingMode: '2d', campos: new Map(), folhas: [], opaco: 1, foto: false, t0: performance.now(), visivel: true });
    this.calmo = matchMedia('(prefers-reduced-motion: reduce)');
    if (base.largo && base.modelo) {
      this.base = base;
      this.larga = this.folha('largo', base.largo.origem, base.largo.grade, { prof: 40, pena: .1 });
    }
    for (const [id, r] of Object.entries(dados)) this.folha(id, r.origem, r.fundo, { prof: 26, pena: 9, norte: r.norte, sul: r.sul });
  }

  // uma folha é uma grade de fundo com posição no mundo: 500 m por célula na região, 80 m na praia
  folha(id, origem, fundo, { prof, pena, norte, sul }) {
    const g = id === 'largo' ? fundo : estica(fundo, { o: 0, l: 0, s: 0, n: 0 }), kx = KM_LAT * Math.cos(origem[0] * Math.PI / 180), x1 = g.x0 + g.nx * g.passo, y1 = g.y0 + g.ny * g.passo, v = [], N = id === 'largo' ? 64 : 10;
    const ponto = (x, y) => { const m = gl.MercatorCoordinate.fromLngLat([origem[1] + x / kx, origem[0] + y / KM_LAT]); return [m.x, m.y, x, y]; };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = [g.x0 + (x1 - g.x0) * i / N, g.y0 + (y1 - g.y0) * j / N], b = [g.x0 + (x1 - g.x0) * (i + 1) / N, g.y0 + (y1 - g.y0) * (j + 1) / N]; v.push(...ponto(a[0], a[1]), ...ponto(b[0], a[1]), ...ponto(a[0], b[1]), ...ponto(b[0], a[1]), ...ponto(b[0], b[1]), ...ponto(a[0], b[1])); }
    const f = { id, g, prof, malha: new Float32Array(v), origem, trens: [], faixa: [sul == null ? -1e4 : (sul - origem[0]) * KM_LAT, norte == null ? 1e4 : (norte - origem[0]) * KM_LAT],
      dentro: [g.x0 + pena, g.y0 + pena, x1 - pena, y1 - pena], pena, caixa: [origem[1] + g.x0 / kx, origem[0] + g.y0 / KM_LAT, origem[1] + x1 / kx, origem[0] + y1 / KM_LAT] };
    this.folhas = this.folhas.filter(o => o.id !== id).concat(f);
    if (this.gl) this.sobe(f);
    return f;
  }
  tira(id) { const f = this.folhas.find(o => o.id === id); if (f && this.gl) { this.gl.deleteBuffer(f.vbo); this.gl.deleteTexture(f.tex); this.gl.deleteVertexArray(f.vao); } this.folhas = this.folhas.filter(o => o.id !== id); }

  onAdd(mapa, g) {
    this.mapa = mapa; this.gl = g;
    const liga = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(o)); return o; };
    this.p = g.createProgram(); g.attachShader(this.p, liga(g.VERTEX_SHADER, VERT)); g.attachShader(this.p, liga(g.FRAGMENT_SHADER, FRAG)); g.linkProgram(this.p);
    this.u = {}; for (const n of ['u_mundo', 'campo', 'dim', 'grade', 'dentro', 'pena', 'faixa', 'passo', 'mistura', 'taxa', 'forca', 'tempo', 'prof', 'so_linha', 'celula', 'opaco', 'kmpx', 'risco', 'vaza', 'vazao', 'ampla', 'troca', 'total', 'regioes[0]', 'abismo', 'fundo', 'meio', 'raso', 'espuma', 'flecha']) this.u[n] = g.getUniformLocation(this.p, n);
    for (const f of this.folhas) { this.sobe(f); if (f === this.larga) continue; f.campo = null; if (f.trens.length) this.calcula(f); }
  }
  onRemove() { this.gl = null; clearTimeout(this.relogio); this.relogio = null; }
  sobe(f) {
    const g = this.gl; f.vao = g.createVertexArray(); f.vbo = g.createBuffer(); f.tex = g.createTexture();
    g.bindVertexArray(f.vao); g.bindBuffer(g.ARRAY_BUFFER, f.vbo); g.bufferData(g.ARRAY_BUFFER, f.malha, g.STATIC_DRAW);
    for (const [n, o] of [['a_merc', 0], ['a_km', 8]]) { const l = g.getAttribLocation(this.p, n); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 16, o); }
    g.bindVertexArray(null); f.pronta = false;
  }

  // trens: {id da folha: [{tp, dir, h}, ...]}. Calcula primeiro o que está à vista.
  ondula(trens, dia, hora) {
    if (this.larga && this.base.modelo) {
      const { modelo, largo } = this.base, horas = modelo.horas;
      const i = dia * horas.length + horas.reduce((a, h, j) => Math.abs(h-hora) < Math.abs(horas[a]-hora) ? j : a, 0);
      if (i !== this.larga.chave) {
        const dados = campoLargo(largo, modelo, i);
        Object.assign(this.larga, dados || { campo: null, trens: [] }, { chave: i, pronta: false });
        this.mapa?.triggerRepaint();
      }
    }
    for (const f of this.folhas) { if (f === this.larga) continue; const t = (trens[f.id] || []).slice(0, 2), k = t.map(x => `${Math.round(x.tp)}|${Math.round(x.dir / 5) * 5}|${Math.round(x.h * 20)}`).join(); f.trens = t; if (k !== f.chave) { f.chave = k; f.falta = true; } }
    const vez = this.vez = (this.vez || 0) + 1, vista = f => { const b = this.mapa?.getBounds(); return !b || !(f.caixa[0] > b.getEast() || f.caixa[2] < b.getWest() || f.caixa[1] > b.getNorth() || f.caixa[3] < b.getSouth()); };
    const fila = this.folhas.filter(f => f.falta).sort((a, b) => vista(b) - vista(a));
    const passo = () => { if (vez !== this.vez) return; const f = fila.shift(); if (!f) return; this.calcula(f); if (fila.length) setTimeout(passo, vista(fila[0]) ? 0 : 60); };
    passo();
  }
  calcula(f) {
    const { nx, ny, h } = f.g, d = new Float32Array(nx * ny * 4);
    const cs = f.trens.map(t => { const tp = Math.round(t.tp), dir = Math.round(t.dir / 5) * 5, k = `${f.id}|${tp}|${dir}`; if (!this.campos.has(k)) { if (this.campos.size > 60) this.campos.delete(this.campos.keys().next().value); this.campos.set(k, chegada(f.g, tp, dir)); } return this.campos.get(k); });
    for (let k = 0; k < nx * ny; k++) { d[4 * k] = cs[0] ? cs[0][k] : 0; d[4 * k + 1] = cs[1] ? cs[1][k] : 0; d[4 * k + 2] = h[k]; }
    f.campo = d; f.pronta = false; f.falta = false; this.mapa?.triggerRepaint();
  }

  render(g, args) {
    const z = this.mapa.getZoom(), lat = this.mapa.getCenter().lat, kmPx = 40075 * Math.cos(lat * Math.PI / 180) / (512 * 2 ** z), u = this.u, c = this.cores, b = this.mapa.getBounds();
    const t = this.calmo.matches ? 0 : (performance.now() - this.t0) / 1000;
    const nivel = alvo => { const l = Math.log2(alvo / .01), n = Math.floor(l), f = l - n; return [.01 * 2 ** n, .01 * 2 ** (n + 1), Math.min(1, Math.max(0, (f - .3) / .4))]; };
    g.useProgram(this.p); g.activeTexture(g.TEXTURE0); g.uniform1i(u.campo, 0); g.uniformMatrix4fv(u.u_mundo, false, args.defaultProjectionData.mainMatrix);
    for (const n of ['abismo', 'fundo', 'meio', 'raso', 'espuma', 'flecha']) g.uniform3f(u[n], ...(this.foto && n === 'flecha' ? [.69, .97, 1] : c[n] || c.fundo));
    g.uniform1f(u.tempo, t); g.uniform1f(u.so_linha, this.foto ? 1 : 0);
    g.uniform1f(u.kmpx, kmPx); g.uniform1f(u.celula, .01 * 2 ** Math.round(Math.log2(kmPx * (z < 7.6 ? 34 : 62) / .01)));
    g.uniform1f(u.risco, Math.min(1, Math.max(0, (z - 6.6) / 1.2))); // de longe, só as setas
    const larga = this.larga?.campo && this.larga;
    const troca = larga ? Math.min(1, Math.max(0, (z-8)/.8)) : 1;
    g.uniform1f(u.troca, troca);
    if (larga) {
      const [lat0, lon0] = larga.origem, k = KM_LAT * Math.cos(lat0 * Math.PI / 180);
      const caixas = this.folhas.filter(f => f.pena === 9 && f.campo).slice(0,12).flatMap(f => {
        const [o,s,l,n] = f.caixa, y = (f.origem[0]-lat0)*KM_LAT;
        return [(o-lon0)*k, Math.max((s-lat0)*KM_LAT,y+f.faixa[0]-9), (l-lon0)*k, Math.min((n-lat0)*KM_LAT,y+f.faixa[1]+9)];
      });
      g.uniform1i(u.total, caixas.length/4);
      if (caixas.length) g.uniform4fv(u['regioes[0]'], caixas);
    }
    const fina = this.folhas.find(f => f !== larga && f.pena < 5 && f.campo), abre = Math.min(1, Math.max(0, (z - 11) / .8));
    for (const f of this.folhas) {
      if (!f.campo || f.caixa[0] > b.getEast() || f.caixa[2] < b.getWest() || f.caixa[1] > b.getNorth() || f.caixa[3] < b.getSouth()) continue;
      const ampla = f === larga, deperto = !ampla && f.pena < 5, op = ampla ? 1 : deperto ? abre : troca;
      g.uniform1f(u.ampla, ampla ? 1 : 0);
      if (larga) g.uniform1f(u.risco, ampla ? .52 : 1);
      if (!op) continue;
      const kx = KM_LAT * Math.cos(f.origem[0] * Math.PI / 180); g.uniform1f(u.vazao, !deperto && fina ? abre : 0);
      if (fina) g.uniform4f(u.vaza, (fina.caixa[0] - f.origem[1]) * kx, (fina.caixa[1] - f.origem[0]) * KM_LAT, (fina.caixa[2] - f.origem[1]) * kx, (fina.caixa[3] - f.origem[0]) * KM_LAT);
      g.bindTexture(g.TEXTURE_2D, f.tex);
      if (!f.pronta) {
        for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.NEAREST], [g.TEXTURE_MAG_FILTER, g.NEAREST], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
        g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); g.pixelStorei(g.UNPACK_ALIGNMENT, 4);
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA32F, f.g.nx, f.g.ny, 0, g.RGBA, g.FLOAT, f.campo); f.pronta = true;
      }
      const um = { tp: 8 }, [p, q] = [f.trens[0] || um, f.trens[1] || um], px = x => 15 + 1.7 * x.tp, a1 = nivel(px(p) * kmPx), a2 = nivel(px(q) * kmPx), forca = x => x.h ? Math.min(.95, .42 + .5 * x.h) : 0;
      g.uniform2i(u.dim, f.g.nx, f.g.ny); g.uniform3f(u.grade, f.g.x0, f.g.y0, f.g.passo); g.uniform4f(u.dentro, ...f.dentro); g.uniform4f(u.pena, f.pena, f.pena, f.pena, f.pena); g.uniform2f(u.faixa, ...f.faixa);
      g.uniform4f(u.passo, a1[0], a1[1], a2[0], a2[1]); g.uniform2f(u.mistura, a1[2], a2[2]); g.uniform2f(u.taxa, 2.6 / p.tp, 2.6 / q.tp); g.uniform2f(u.forca, forca(f.trens[0] || {}), .35 * forca(f.trens[1] || {}));
      g.uniform1f(u.prof, f.prof); g.uniform1f(u.opaco, op);
      g.bindVertexArray(f.vao); g.drawArrays(g.TRIANGLES, 0, f.malha.length / 4);
    }
    g.bindVertexArray(null);
    // 25 quadros por segundo bastam, e a bateria agradece
    if (!this.calmo.matches && this.visivel && !document.hidden && !this.relogio) this.relogio = setTimeout(() => { this.relogio = null; this.mapa?.triggerRepaint(); }, 40);
  }
}

// ---- o mapa com as praias

export class Mapa {
  // praias: [{id, nome, lat, lon}]; aoTocar(id) quando alguém escolhe um pino
  constructor(caixa, { base, regioes, praias, cores, espaco, aoTocar }) {
    this.praias = praias; this.cores = cores.css; this.espaco = espaco; this.base = base;
    this.mapa = new gl.Map({ container: caixa, pixelRatio: Math.min(2, devicePixelRatio || 1), style: estilo(cores.css, base, praias), bounds: [[-41.2, -21.35], [-39.4, -18.3]], maxBounds: LIMITES, minZoom: 5, maxZoom: 16.5, dragRotate: false, pitchWithRotate: false, touchPitch: false, renderWorldCopies: false, attributionControl: { compact: true }, locale: TEXTOS, fadeDuration: 180, scrollZoom: false });
    const m = this.mapa; m.touchZoomRotate.disableRotation(); m.keyboard.disableRotation();
    m.addControl(new gl.NavigationControl({ showCompass: false }), 'bottom-left');
    m.addControl(new gl.GeolocateControl({ positionOptions: { enableHighAccuracy: false }, fitBoundsOptions: { maxZoom: 11 } }), 'bottom-left');
    m.addControl(new gl.FullscreenControl({ container: caixa.parentElement, pseudo: true }), 'bottom-left');
    // a roda do mouse rola a página até a pessoa mexer no mapa; aí passa a aproximar
    m.on('mousedown', () => m.scrollZoom.enable()); m.getCanvasContainer().parentElement.addEventListener('mouseleave', () => m.scrollZoom.disable());
    this.ondas = new Ondas(regioes, base); this.ondas.cores = cores.gl;
    m.on('style.load', () => { m.addLayer(this.ondas, 'terra'); this.camada(this.foto); });
    m.on('error', e => { if (e.sourceId === 'ruas' && !this.rua) this.semRua(); });
    m.on('sourcedata', e => { if (e.sourceId === 'ruas' && e.isSourceLoaded) this.rua = true; });
    this.pinos = praias.map(p => {
      const e = document.createElement('button'); e.type = 'button'; e.className = 'pino'; e.tabIndex = -1; e.dataset.k = p.id;
      const nota = document.createElement('i'), nome = document.createElement('span'); nome.textContent = p.nome; e.append(nota, nome);
      e.onclick = ev => { ev.stopPropagation(); aoTocar(p.id); };
      const marca = new gl.Marker({ element: e, anchor: 'bottom', offset: [0, -5] }).setLngLat([p.lon, p.lat]).addTo(m); e.removeAttribute('aria-label');
      return { p, e, nota, marca, larg: 0 };
    });
    m.on('move', () => this.arruma()); m.on('resize', () => this.arruma());
    new IntersectionObserver(x => { this.ondas.visivel = x.at(-1).isIntersecting; if (this.ondas.visivel) m.triggerRepaint(); }).observe(caixa);
    document.addEventListener('visibilitychange', () => m.triggerRepaint());
  }

  // sem os blocos de rua: o fundo vira mar e a terra vem da costa guardada aqui
  semRua() { const m = this.mapa; if (!m.getLayer('reserva')) return; m.setPaintProperty('chao', 'background-color', this.cores.fundo); m.setLayoutProperty('reserva', 'visibility', 'visible'); }

  pinta(cores) { this.cores = cores.css; this.ondas.cores = cores.gl; this.rua = false; this.mapa.setStyle(estilo(cores.css, this.base, this.praias), { diff: false }); }

  camada(foto) {
    this.foto = foto; this.ondas.foto = foto; const m = this.mapa;
    if (!m.getLayer('foto')) return;
    m.setLayoutProperty('foto', 'visibility', foto ? 'visible' : 'none');
    m.moveLayer('ondas', foto ? 'nome-rua' : 'terra');
    for (const id of ['nome-rua', 'bairro', 'cidade-nome', 'capital', 'estado']) { m.setPaintProperty(id, 'text-color', foto ? '#fff' : this.cores.nome); m.setPaintProperty(id, 'text-halo-color', foto ? '#0b2233' : this.cores.terra); }
    m.triggerRepaint();
  }

  // valores: {id: {nota, classe, rotulo}}
  notas(valores, escolhida) {
    this.escolhida = escolhida;
    for (const q of this.pinos) { const v = valores[q.p.id]; q.valor = v.valor ?? -1; q.nota.className = v.classe; q.nota.textContent = v.nota; q.e.setAttribute('aria-label', v.rotulo); q.e.setAttribute('aria-pressed', q.p.id === escolhida); q.larg = 0; }
    this.arruma();
  }

  // Quem tem nota maior aparece com nome; quem não cabe vira só a nota, ou um ponto.
  arruma() {
    const m = this.mapa, feitos = [], larguras = [];
    for (const q of this.pinos) if (!q.larg) larguras.push(q);
    if (larguras.length) { for (const q of larguras) q.e.dataset.modo = 'cheio'; for (const q of larguras) q.larg = q.e.offsetWidth; }
    const cabe = (x, y, l, a) => !feitos.some(b => x - l / 2 < b[2] && x + l / 2 > b[0] && y - a < b[3] && y > b[1]), poe = (x, y, l, a) => feitos.push([x - l / 2 - 2, y - a - 2, x + l / 2 + 2, y + 2]);
    const fila = [...this.pinos].sort((a, b) => (b.p.id === this.escolhida) - (a.p.id === this.escolhida) || b.valor - a.valor);
    for (const q of fila) {
      const { x, y } = m.project([q.p.lon, q.p.lat]), modo = cabe(x, y - 5, q.larg, 38) ? 'cheio' : cabe(x, y - 5, 42, 38) ? 'nota' : 'ponto';
      if (modo !== 'ponto') poe(x, y - 5, modo === 'cheio' ? q.larg : 42, 38);
      if (q.e.dataset.modo !== modo) q.e.dataset.modo = modo;
      q.e.style.zIndex = q.p.id === this.escolhida ? 3 : modo === 'ponto' ? 1 : 2;
    }
  }

  voa(pontos, op = {}) {
    if (!pontos.length) return;
    const b = new gl.LngLatBounds(); for (const p of pontos) b.extend([p.lon, p.lat]);
    this.mapa.fitBounds(b, { padding: this.espaco(), maxZoom: 11.5, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1100, ...op });
  }
  aproxima(p, zoom = 13.2) { const e = this.espaco(); this.mapa.flyTo({ center: [p.lon, p.lat], zoom, padding: e, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1400 }); }
  aVista(p) { const e = this.espaco(), c = this.mapa.getContainer(), { x, y } = this.mapa.project([p.lon, p.lat]); return this.mapa.getZoom() > 7.6 && x > e.left * .5 && x < c.clientWidth - e.right && y > 40 && y < c.clientHeight - e.bottom; }

  // a grade fina de uma praia, que aparece quando chega perto
  praia(id, d) { for (const f of this.ondas.folhas) if (f.id.startsWith('praia:') && f.id !== `praia:${id}`) this.ondas.tira(f.id); if (!this.ondas.folhas.some(f => f.id === `praia:${id}`)) this.ondas.folha(`praia:${id}`, d.origem, d.fundo, { prof: 18, pena: 1.3 }); }
  atualizaLargo(modelo, grade) {
    if (grade && modelo && !this.ondas.larga) {
      this.base.largo = grade;
      this.ondas.base = this.base;
      this.ondas.larga = this.ondas.folha('largo', grade.origem, grade.grade, { prof: 40, pena: .1 });
      // A grade larga deve ser desenhada antes das folhas da costa.
      this.ondas.folhas.unshift(this.ondas.folhas.pop());
    }
    if (!this.ondas.larga) return;
    this.base.modelo = modelo;
    // A mesma posição na semana agora aponta pra uma nova rodada.
    this.ondas.larga.chave = null;
    if (!modelo) this.ondas.larga.campo = null;
  }
  ondula(trens, dia, hora) { this.ondas.ondula(trens, dia, hora); }
}
