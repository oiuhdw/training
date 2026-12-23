import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { fitBody, bodyMeasures } from '../js/bodyfit.js';
import { MNAME } from '../js/strength.js';
import { MUSCLES } from '../js/body3d.js';
const raw = gunzipSync(readFileSync(new URL('../assets/body.dat', import.meta.url))), buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), [n, t] = new Uint32Array(buf, 0, 2);
const P = (o) => new Float32Array(new Int16Array(buf, o, n * 3)).map((x) => x / 32767), male = P(8), female = P(8 + n * 6), o = 8 + n * 12 + t * 6, ids = new Uint8Array(buf, o, n), arm = new Uint8Array(buf, o + 3 * n, n);
test('Modell: jeder Muskel hat eine Fläche und einen Namen', () => { assert.equal(raw.length, o + 4 * n); for (const [i, m] of MUSCLES.entries()) { if (!i) continue; assert.ok(MNAME[m], m); assert.ok(ids.filter((x) => x === i).length > 200, m); } assert.equal(MUSCLES.length - 1, Object.keys(MNAME).length); });
for (const [name, pos] of [['männlich', male], ['weiblich', female]]) test(`Figur folgt den Maßen (${name})`, () => {
  const m = bodyMeasures(pos, arm); console.log(name, Object.fromEntries(Object.entries(m).map(([k, v]) => [k, +(v * 178).toFixed(1)])));
  assert.equal(fitBody(pos, arm, {}), pos);
  for (const [w, h] of [[1.12, 1.06], [0.93, 0.96]]) { const s = { height: 178, waist: m.waist * 178 * w, hip: m.hip * 178 * h, shoulder: m.shoulder * 178, thigh: m.thigh * 178 }, r = bodyMeasures(fitBody(pos, arm, s), arm); assert.ok(Math.abs(r.waist / m.waist / w - 1) < 0.03, `Taille ${r.waist / m.waist}`); assert.ok(Math.abs(r.hip / m.hip / h - 1) < 0.03, `Hüfte ${r.hip / m.hip}`); }
  const x = fitBody(pos, arm, { height: 178, waist: 400, hip: 5 }); assert.ok(x.every(Number.isFinite));
});
