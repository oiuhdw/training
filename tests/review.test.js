import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/review.js';
const act = (id, d, type, min, x = {}) => ({ id, start_date_local: d + 'T17:00:00', type, moving_time: min * 60, distance: 5000, name: 'Geheimer Ort', ...x });
const S = () => ({ activities: [act('a', '2026-12-14', 'Run', 60), act('b', '2026-12-16', 'Swim', 45), act('c', '2026-12-20', 'Ride', 90), act('d', '2026-12-08', 'Run', 60)], wellness: { '2026-12-14': { sleepSecs: 6 * 3600 }, '2026-12-15': { sleepSecs: 6 * 3600 }, '2026-12-16': { sleepSecs: 6.5 * 3600 } }, checkins: {}, rpe: {}, tags: {}, sore: {}, lifts: {}, own: {}, scans: [], food: {}, race: {}, free: [60, 60, 60, 60, 60, 90, 90], plans: { '2026-12-14': { days: { '2026-12-14': {}, '2026-12-17': {} } } } });
test('Woche: sonntags die laufende, sonst die letzte', () => { assert.equal(R.reviewWeek('2026-12-20'), '2026-12-14'); assert.equal(R.reviewWeek('2026-12-23'), '2026-12-14'); });
test('Rückblick zählt nur die Woche und nennt Fehlendes', () => { const r = R.weekReview('2026-12-14', S()); assert.equal(r.n, 3); assert.equal(Math.round(r.min), 195); assert.equal(r.planned, 1); assert.ok(r.next.some((x) => /Schlaf/.test(x))); assert.ok(r.next.some((x) => /Nicht dabei/.test(x))); });
test('leere Woche', () => { const r = R.weekReview('2026-11-02', S()); assert.equal(r.n, 0); assert.deepEqual(r.next, []); });
test('Karte: Strecke liegt im Ausschnitt und auf den richtigen Kacheln', () => {
  const v = R.mapView([[51.0, 7.0], [51.02, 7.03]]); assert.ok(v.path.every(([x, y]) => x >= 0 && x <= 320 && y >= 0 && y <= 180)); assert.ok(v.tiles.length <= 24);
  const [px, py] = v.path[0], t = v.tiles.find((t) => px >= t.l * 3.2 && px < t.l * 3.2 + 128 && py >= t.t * 1.8 && py < t.t * 1.8 + 128), n = 2 ** t.z, r = 51 * Math.PI / 180;
  assert.equal(t.x, Math.floor(187 / 360 * n)); assert.equal(t.y, Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n));
});
test('Coach-Text: nur gewählte Daten, keine Namen von Einheiten', () => {
  const s = S(); s.scans = [{ date: '2026-12-20', weight: 74, m: { waist: 80, hip: 95, shoulder: 48 } }];
  const none = R.coachText('Test?', s, {}, '2026-12-23'), all = R.coachText('Test?', s, { training: 1, health: 1, feel: 1, strength: 1, food: 1, body: 1 }, '2026-12-23');
  assert.ok(!/Taille|Trainings der letzten/.test(none)); assert.ok(/Taille 80/.test(all) && /Laufen/.test(all) && all.endsWith('Meine Frage: Test?')); assert.ok(!/Geheimer/.test(all));
});
test('Ernährung: eigene Eingabe geht vor', () => { const s = S(); s.wellness['2026-12-23'] = { kcalConsumed: 2000, protein: 100 }; assert.equal(R.foodOf('2026-12-23', s).kcal, 2000); s.food['2026-12-23'] = { kcal: 2500 }; assert.equal(R.foodOf('2026-12-23', s).kcal, 2500); assert.equal(R.foodOf('2026-12-22', s), null); });
