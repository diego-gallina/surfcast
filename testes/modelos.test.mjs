import test from 'node:test';
import assert from 'node:assert/strict';
import { resumo } from '../site/modelos.js';

test('cruza só modelos distintos e na mesma hora', () => {
  const cm = {mfwam:[40, 61], gfs:[39, 94], gwam:[50, 146], outro:[40, 61]};
  const primeiro = resumo(cm,0);
  assert.equal(primeiro.frase, '2 de 3 dão série na canela');
  assert.equal(primeiro.mediana, .4);
  const segundo = resumo(cm,1);
  assert.equal(segundo.frase, 'Modelos divididos · 0,61 a 1,46 m');
  assert.equal(segundo.mediana, .94);
  assert.equal(segundo.mix, .68);
  assert.equal(segundo.linhas.length, 3);
});

test('não inventa o terceiro voto e reconhece mar liso', () => {
  assert.equal(resumo(undefined,0), null);
  assert.equal(resumo({gfs:[0],mfwam:[null]},0), null);
  assert.equal(resumo({gfs:[0],mfwam:[20]},0).frase, '2 modelos dão série quase lisa');
  assert.equal(resumo({gfs:[100],mfwam:[90]},0).mediana, null);
  assert.equal(resumo({gfs:[100],mfwam:[90]},0).mix, null);
});
