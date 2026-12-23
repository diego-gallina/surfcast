import test from 'node:test';
import assert from 'node:assert/strict';
import { chegada, veloz } from '../site/mar.js';

const grade = (nx, ny, h) => ({ nx, ny, passo: .1, x0: 0, y0: 0, h: Float32Array.from({ length: nx * ny }, (_, k) => h(k % nx, Math.floor(k / nx))) });

test('fundo plano: a crista viaja reta, na direção certa', () => {
  const g = grade(60, 60, () => 30), t = chegada(g, 10, 180); // ondulação de sul anda para o norte
  for (const [i, j] of [[30, 10], [10, 40], [50, 55]]) assert.ok(Math.abs(t[j * 60 + i] - (j + .5) * .1) < .02);
});

test('no raso a onda anda mais devagar, e a crista atrasa e dobra', () => {
  assert.ok(veloz(10, 3) < .5 * veloz(10, 60));
  const g = grade(60, 60, i => i < 30 ? 4 : 30), t = chegada(g, 12, 180);
  assert.ok(t[50 * 60 + 5] > t[50 * 60 + 55] + .5);
});

test('atrás da ilha a onda chega depois, contornando', () => {
  const g = grade(60, 60, (i, j) => i > 20 && i < 40 && j > 25 && j < 32 ? 0 : 30), t = chegada(g, 10, 180);
  assert.ok(t[34 * 60 + 30] > 3.45 && t[34 * 60 + 30] < 6);
});
