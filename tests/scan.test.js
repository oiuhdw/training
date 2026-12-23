import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/scanmath.js';
test('Breite wird auch zwischen Bildpunkten genau bestimmt', () => { const m = new Float32Array(20); for (let x = 5; x < 11; x++) m[x] = 1; m[4] = 0.25; assert.ok(Math.abs(M.run(m, 20, 0, 8).w - 6.17) < 0.2); assert.equal(M.run(new Float32Array(100), 100, 0, 50), null); });
test('Umfang: Kreis und Ellipse', () => { assert.ok(Math.abs(M.ellipse(20, 20) - 62.83) < 0.01); assert.ok(Math.abs(M.ellipse(32, 20) - 82.7) < 0.3); });
const spin = (n, f = (p) => Math.cos(p * 2 * Math.PI)) => Array.from({ length: n }, (_, i) => ({ turn: 0.25 * f(Math.max(0, Math.min(1, (i - 5) / (n - 10)))) }));
test('Drehung wird erkannt', () => { const a = M.anchors(spin(64)); assert.ok(a.front < a.s1 && a.s1 < a.back && a.back < a.s2 && a.s2 < a.end); assert.ok(Math.abs(a.back - 32) <= 1); const v = M.viewIndices(a); assert.equal(v.length, 24); assert.ok(v.every((x, i) => !i || x >= v[i - 1])); });
test('keine oder halbe Drehung wird abgelehnt', () => { assert.ok(M.anchors(spin(64, () => 1)).error); assert.ok(M.anchors(spin(64, (p) => Math.cos(p * Math.PI / 2))).error); assert.ok(M.anchors(spin(64, (p) => Math.cos(p * Math.PI))).error); assert.ok(M.anchors(Array(64).fill(null)).error); });
test('Körperfett: Formeln, Bereiche und fehlende Angaben', () => {
  assert.equal(Math.round(M.bodyFat({ sex: 'm', height: 180, waist: 82 }).v), 20);
  const n = M.bodyFat({ sex: 'm', height: 180, waist: 90, tape: { waist: 82, neck: 38 } }); assert.ok(Math.abs(n.v - 13.7) < 0.5); assert.equal(n.by, 'Maßband');
  assert.equal(M.bodyFat({ sex: '', height: 180, waist: 82 }), null); assert.equal(M.masses(null, n), null);
  const ms = M.masses(75, n); assert.ok(ms.muscle[0] < ms.muscle[1] && ms.muscle[1] < ms.lean[1]);
});
test('kleine Änderungen gelten als unsicher', () => { assert.equal(M.change('waist', 82, 80).sure, false); assert.equal(M.change('waist', 82, 78).sure, true); assert.equal(M.change('thigh', null, 1), null); });
test('Drehung klappt auch, wenn vorne und hinten verwechselt werden', () => {
  const x = '-19 -19 -19 -19 -19 -19 -19 -19 18 17 15 13 11 7 4 2 -1 -1 -3 -7 -10 -12 -14 -17 -18 -19 -19 -19 -20 -20 -20 -19 -19 -18 -18 -16 -14 -11 -8 -5 -2 -1 3 4 8 10 12 -15 -17 -17 -18 -18 -19 -19 -19 -19 -19 -19 -19 -19'.split(' ').map((t) => ({ turn: t / 100 }));
  const a = M.anchors(x); assert.ok(!a.error); assert.ok(a.front <= 9 && Math.abs(a.s1 - 16) < 2 && Math.abs(a.back - 29) < 3 && Math.abs(a.s2 - 41) < 2 && a.end >= 48);
  const q = '-19 -19 -19 -19 -19 -19 -20 -19 -20 -19 -19 -19 -19 -19 -19 -19 -17 -18 14 4 17 17 17 17 17 16 16 16 15 15 14 11 13 12 11 11 9 9 8 8 7 6 4 4 3 3 2 2 2 1 0 -1 -1 -1 -1 -1 -1 -1 -1 -1 -1'.split(' ').map((t) => ({ turn: t / 100 })); assert.ok(M.anchors(q).error);
});
