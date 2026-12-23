import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../js/strength.js';
const T = '2027-01-13', act = (id, type, date, min) => ({ id, type, start_date_local: `${date}T17:00:00`, moving_time: min * 60 });
const ctx = (o) => ({ activities: [], tags: {}, lifts: {}, own: {}, ...o });
test('alle Übungen verweisen auf bekannte Muskeln', () => { for (const e of Object.values(K.EXERCISES)) for (const m of [...e.a, ...e.b]) assert.ok(K.MNAME[m], `${e.n}: ${m}`); });
test('jeder Muskel hat mindestens eine Übung', () => { for (const m of Object.keys(K.MNAME)) assert.ok(Object.values(K.EXERCISES).some((e) => e.a.includes(m)), m); });
test('Sätze zählen voll für Haupt- und halb für Hilfsmuskeln, leere nicht', () => {
  const { load } = K.muscleLoad(T, 7, ctx({ lifts: { [T]: [{ ex: 'bench', sets: [{ kg: 60, n: 8 }, { kg: 60, n: 8 }, { kg: 60, n: 0 }] }] } }));
  assert.equal(load.chest, 2); assert.equal(load.triceps, 1); assert.equal(load.quads, 0);
});
test('Zeitraum: genau 7 Tage', () => {
  const l = (d) => K.muscleLoad(T, 7, ctx({ lifts: { [d]: [{ ex: 'fly', sets: [{ n: 10 }] }] } })).load.chest;
  assert.equal(l('2027-01-07'), 1); assert.equal(l('2027-01-06'), 0);
});
test('Hyrox: Tagebuch ersetzt die Schätzung; Gym ohne Tagebuch wird gemeldet', () => {
  const activities = [act('h', 'HighIntensityIntervalTraining', T, 60)];
  assert.equal(K.muscleLoad(T, 7, ctx({ activities })).load.quads, 5);
  assert.equal(K.muscleLoad(T, 7, ctx({ activities, lifts: { [T]: [{ ex: 'sledpush', sets: [{ kg: 100, n: 50 }] }] } })).load.quads, 1);
  assert.equal(K.muscleLoad(T, 7, ctx({ activities: [act('g', 'WeightTraining', T, 60)] })).missing, 1);
});
test('letztes Mal, Maximum und eigene Übungen', () => {
  const lifts = { '2027-01-05': [{ ex: 'squat', sets: [{ kg: 100, n: 6 }] }], [T]: [{ ex: 'squat', sets: [{ kg: 105, n: 5 }] }] };
  assert.equal(K.lastTime(lifts, 'squat', T).date, '2027-01-05'); assert.equal(K.lastTime(lifts, 'squat', '2027-01-05'), null);
  assert.equal(Math.round(K.oneRm({ kg: 100, n: 6 })), 120); assert.equal(K.oneRm({ kg: 50, n: 20 }), null); assert.equal(K.progress(lifts, 'squat').length, 2);
  assert.equal(K.muscleLoad(T, 7, ctx({ own: { x1: { n: 'Test', u: 'wdh', a: ['chest'], b: [] } }, lifts: { [T]: [{ ex: 'x1', sets: [{ n: 5 }] }, { ex: 'weg', sets: [{ n: 5 }] }] } })).load.chest, 1);
});
test('Schwachstellen meiden Muskelkater', () => {
  const { load } = K.muscleLoad(T, 7, ctx({}));
  assert.ok(!K.weakSpots(load, { chest: 4 }, 12).some((w) => w.m === 'chest'));
  assert.deepEqual(K.soreConflict('run', { quads: 4, calves: 2, chest: 5 }), ['quads']);
});
