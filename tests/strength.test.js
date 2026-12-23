import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../js/strength.js';
const T = '2027-01-13', act = (id, type, date, min) => ({ id, type, start_date_local: `${date}T17:00:00`, moving_time: min * 60 });
const ctx = (o) => ({ activities: [], tags: {}, lifts: {}, own: {}, ...o });
test('alle Übungen verweisen auf bekannte Muskeln', () => { for (const e of Object.values(K.EXERCISES)) for (const m of [...e.a, ...e.b]) assert.ok(K.MNAME[m], `${e.n}: ${m}`); });
test('jeder Muskel hat mindestens eine Übung', () => { for (const m of Object.keys(K.MNAME)) assert.ok(Object.values(K.EXERCISES).some((e) => e.a.includes(m)), m); });
test('Sätze zählen voll für Haupt- und halb für Hilfsmuskeln, leere nicht', () => {
  const { load } = K.muscleLoad(T, 7, ctx({ lifts: { [T]: [{ ex: 'bench', sets: [{ kg: 60, n: 8 }, { kg: 60, n: 8 }, { kg: 60, n: 0 }] }] } }));
  assert.equal(load.lowerchest, 2); assert.equal(load.upperchest, 1); assert.equal(load.triceps, 1); assert.equal(load.quadmid, 0);
});
test('Zeitraum: genau 7 Tage', () => {
  const l = (d) => K.muscleLoad(T, 7, ctx({ lifts: { [d]: [{ ex: 'fly', sets: [{ n: 10 }] }] } })).load.upperchest;
  assert.equal(l('2027-01-07'), 1); assert.equal(l('2027-01-06'), 0);
});
test('Hyrox: Tagebuch ersetzt die Schätzung; Gym ohne Tagebuch wird gemeldet', () => {
  const activities = [act('h', 'HighIntensityIntervalTraining', T, 60)];
  assert.equal(K.muscleLoad(T, 7, ctx({ activities })).load.quadouter, 5);
  assert.equal(K.muscleLoad(T, 7, ctx({ activities, lifts: { [T]: [{ ex: 'sledpush', sets: [{ kg: 100, n: 50 }] }] } })).load.quadouter, 1);
  assert.equal(K.muscleLoad(T, 7, ctx({ activities: [act('g', 'WeightTraining', T, 60)] })).missing, 1);
});
test('letztes Mal, Maximum und eigene Übungen', () => {
  const lifts = { '2027-01-05': [{ ex: 'squat', sets: [{ kg: 100, n: 6 }] }], [T]: [{ ex: 'squat', sets: [{ kg: 105, n: 5 }] }] };
  assert.equal(K.lastTime(lifts, 'squat', T).date, '2027-01-05'); assert.equal(K.lastTime(lifts, 'squat', '2027-01-05'), null);
  assert.equal(Math.round(K.oneRm({ kg: 100, n: 6 })), 120); assert.equal(K.oneRm({ kg: 50, n: 20 }), null); assert.equal(K.progress(lifts, 'squat').length, 2);
  assert.equal(K.muscleLoad(T, 7, ctx({ own: { x1: { n: 'Test', u: 'wdh', a: ['chest'], b: [] } }, lifts: { [T]: [{ ex: 'x1', sets: [{ n: 5 }] }, { ex: 'weg', sets: [{ n: 5 }] }] } })).load.lowerchest, 1);
});
test('Schwachstellen meiden Muskelkater', () => {
  const { load } = K.muscleLoad(T, 7, ctx({}));
  assert.ok(!K.weakSpots(load, { upperchest: 4 }, 30).some((w) => /chest/.test(w.m)));
  assert.deepEqual(K.soreConflict('run', { quadmid: 4, calves: 2, lowerchest: 5 }), ['quadmid']);
});
test('Vorschläge: höchstens einer je Muskelgruppe', () => { const w = K.weakSpots(K.muscleLoad(T, 7, ctx({})).load, {}, 30).map((x) => K.siblings(x.m)[0]); assert.equal(new Set(w).size, w.length); });
test('alte Einträge werden einmalig auf einzelne Muskeln übertragen', () => {
  const S = { sore: { [T]: { chest: 3, calves: 2, traps: 1, biceps: 4 } } }; assert.ok(K.upgrade(S));
  const want = { upperchest: 3, lowerchest: 3, calves: 2, soleus: 2, traps: 1, midback: 1, biceps: 4 }; assert.deepEqual(S.sore[T], want);
  S.sore[T] = { calves: 5 }; assert.equal(K.upgrade(S), false); assert.deepEqual(S.sore[T], { calves: 5 });
});
test('Namen: vollständige Gruppen werden zusammengefasst', () => { assert.equal(K.soreText({ upperchest: 3, lowerchest: 3, biceps: 4, quadmid: 2 }), 'Bizeps 4/5, Brust 3/5, Oberschenkel vorne Mitte 2/5'); });
test('zuletzt trainiert: Tagebuch und Ausdauer', () => {
  const c = ctx({ activities: [act('r', 'Run', '2027-01-12', 40)], lifts: { '2027-01-10': [{ ex: 'curl', sets: [{ kg: 12, n: 10 }] }] } });
  assert.deepEqual(K.lastTrained('biceps', T, c), { date: '2027-01-10', by: 'Bizepscurl' }); assert.equal(K.lastTrained('calves', T, c).by, 'Laufen'); assert.equal(K.lastTrained('upperchest', T, c), null);
});
