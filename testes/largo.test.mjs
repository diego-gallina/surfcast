import test from 'node:test';
import assert from 'node:assert/strict';
import { campoLargo } from '../site/largo.js';

const base = { origem: [0,0], grade: { nx: 5, ny: 4, passo: 9, x0: -18, y0: -18 },
  fundura: 4500, z: btoa('ÿ'.repeat(20)), mascara: btoa('\0' + 'ÿ'.repeat(19)) };
const modelo = { onde: [[0,-1],[0,1]], dir: [[359,1],[90,90]], h: [[10,10],[10,10]], tp: [[8,8],[8,8]] };
test('norte cruza zero sem inverter a onda e mantém a máscara', () => {
  const { campo: c } = campoLargo(base,modelo,0);
  assert.equal(c[2],4500); assert.equal(c[3],0); assert.equal(c[7],1);
  for (let k=0; k<15; k++) assert.ok(Math.abs(c[k*4+20]-c[k*4]+9)<.1);
});
test('onda de leste anda pra oeste até a borda livre', () => {
  const { campo: c } = campoLargo(base,modelo,1);
  for (let k=0; k<20; k++) if (k%5) assert.ok(Math.abs(c[k*4]-c[k*4-4]+9)<.01);
  assert.equal(campoLargo(base,modelo,2),null);
});
