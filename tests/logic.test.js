import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const T = '2027-01-13';
const well = (over = {}) => {
  const w = {};
  for (let i = 1; i <= 28; i++) w[L.addDays(T, -i)] = { sleepSecs: 7.5 * 3600, restingHR: 50, hrv: 70 };
  w[T] = { sleepSecs: 7.5 * 3600, restingHR: 50, hrv: 70, ...over };
  return w;
};
const mid = { fatigue: 3, soreness: 3, stress: 3, pain: 0 };
const act = (id, type, date, min, o = {}) => ({ id, type, start_date_local: `${date}T17:00:00`, moving_time: min * 60, ...o });

test('normaler Tag ergibt 50', () => assert.equal(L.readiness(T, well(), { [T]: mid }).score, 50));
test('ohne Daten gibt es keine Zahl', () => {
  const r = L.readiness(T, {}, {});
  assert.equal(r.score, null); assert.equal(L.recommend(r).level, null);
});
test('nur Form reicht nicht', () => assert.equal(L.readiness(T, { [T]: { ctl: 30, atl: 20 } }, {}).score, null));
test('Handeingabe ersetzt fehlende Uhrwerte, Uhr hat Vorrang', () => {
  assert.equal(L.dayValues(T, {}, { [T]: { sleep: 6 } }).sleep, 6);
  assert.equal(L.dayValues(T, well(), { [T]: { sleep: 6 } }).sleep, 7.5);
});
test('kurzer Schlaf und hoher Ruhepuls schlagen locker vor', () => {
  const fresh = { fatigue: 1, soreness: 1, stress: 1, pain: 0 };
  for (const o of [{ sleepSecs: 5 * 3600 }, { restingHR: 57 }]) {
    const r = L.readiness(T, well(o), { [T]: fresh });
    assert.equal(L.recommend(r, fresh).level, 'locker');
  }
});
test('starke Schmerzen führen immer zu Pause', () => {
  const c = { fatigue: 1, soreness: 1, stress: 1, pain: 3 };
  assert.equal(L.recommend(L.readiness(T, well(), { [T]: c }), c).level, 'pause');
});
test('Sportarten werden erkannt und sind änderbar', () => {
  assert.equal(L.sportOf({ id: 1, type: 'OpenWaterSwim' }), 'swim');
  assert.equal(L.sportOf({ id: 1, type: 'VirtualRide' }), 'bike');
  assert.equal(L.sportOf({ id: 1, type: 'WeightTraining' }), 'gym');
  assert.equal(L.sportOf({ id: 1, type: 'HighIntensityIntervalTraining' }), 'hyrox');
  assert.equal(L.sportOf({ id: 1, type: 'WeightTraining' }, { 1: 'hyrox' }), 'hyrox');
});
test('Datum: Zeitumstellung und Wochenstart', () => {
  assert.equal(L.addDays('2027-03-27', 2), '2027-03-29');
  assert.equal(L.daysBetween('2027-03-27', '2027-03-29'), 2);
  assert.equal(L.monday('2027-01-17'), '2027-01-11');
});

const free = [60, 60, 60, 60, 60, 90, 90];
test('Wochenplan: 6 Einheiten, 1 freier Tag, Zeitgrenzen, alle Sportarten', () => {
  for (let w = 0; w < 8; w++) {
    const mon = L.addDays('2027-01-04', w * 7), p = L.buildWeek({ mon, from: mon, free });
    const xs = Object.entries(p);
    assert.equal(xs.length, 6);
    for (const [d, s] of xs) assert.ok(s.min <= free[L.weekday(d)]);
    assert.equal(new Set(xs.map(([, s]) => s.sport)).size, 5);
    const order = L.weekDates(mon).map((d) => p[d]?.sport);
    for (let i = 1; i < 7; i++) {
      assert.ok(!order[i] || order[i] !== order[i - 1], 'gleiche Sportart hintereinander');
      assert.ok(!(['gym', 'hyrox'].includes(order[i]) && ['gym', 'hyrox'].includes(order[i - 1])), 'Gym neben Hyrox');
    }
    assert.ok(L.weekday(xs.find(([, s]) => s.sport === 'bike')[0]) >= 5, 'Rad am Wochenende');
  }
});
test('Wochenplan zählt Erledigtes und plant nur ab heute', () => {
  const mon = '2027-01-11';
  const p = L.buildWeek({ mon, from: '2027-01-13', free, activities: [act('a', 'Swim', '2027-01-11', 45), act('b', 'Run', '2027-01-12', 50)] });
  assert.ok(Object.keys(p).every((d) => d >= '2027-01-13'));
  assert.ok(Object.keys(p).length <= 4);
  assert.equal(Object.values(p).filter((s) => s.sport === 'run').length + Object.values(p).filter((s) => s.sport === 'swim').length <= 1, true);
});
test('Tage ohne Zeit bleiben frei', () => {
  const mon = '2027-01-11', p = L.buildWeek({ mon, from: mon, free: [0, 60, 0, 60, 0, 90, 0] });
  assert.deepEqual(Object.keys(p).map(L.weekday).sort(), [1, 3, 5]);
  assert.deepEqual(L.buildWeek({ mon, from: mon, free: [0, 0, 0, 0, 0, 0, 0] }), {});
});
test('Lauf wächst höchstens um 10 %', () => {
  const mon = '2027-01-11', p = L.buildWeek({ mon, from: mon, free, activities: [act('r', 'Run', '2027-01-06', 40)] });
  for (const s of Object.values(p)) if (s.sport === 'run') assert.ok(s.min <= 45);
});
test('Belastung: vorhandener Wert, sonst Schätzung', () => {
  assert.deepEqual(L.loadOf({ id: 1, icu_training_load: 55, moving_time: 3600 }), { value: 55, estimated: false });
  assert.deepEqual(L.loadOf({ id: 1, moving_time: 3600 }, { 1: 8 }), { value: 96, estimated: true });
});
test('Streams: Strecke in beiden Formaten, Kilometerzeiten, Drift', () => {
  const n = 3601, time = Array.from({ length: n }, (_, i) => i);
  const base = [{ type: 'time', data: time }, { type: 'distance', data: time.map((t) => t * 3) },
    { type: 'heartrate', data: time.map((t) => (t < 2100 ? 140 : 154)) }];
  const a = L.digestStreams([...base, { type: 'latlng', data: time.map((t) => 51 + t / 1e5), data2: time.map(() => 7) }]);
  const b = L.digestStreams([...base, { type: 'latlng', data: time.map((t) => [51 + t / 1e5, 7]) }]);
  assert.deepEqual(a.route[0], [51, 7]); assert.deepEqual(a.route, b.route);
  assert.equal(a.splits.length, 10); assert.ok(Math.abs(a.drift - 9.09) < 0.2);
  assert.deepEqual(L.digestStreams([]), { route: null, splits: [], drift: null });
});
test('Analyse vergleicht erst ab 3 Einheiten', () => {
  const xs = [1, 2, 3].map((i) => act('r' + i, 'Run', L.addDays(T, -i * 3), 50, { distance: 9000, average_heartrate: 150 }));
  const a = act('x', 'Run', T, 60, { distance: 11880, average_heartrate: 150 });
  assert.match(L.analyse(a, [a, ...xs])[0].x, /20 % länger als dein Schnitt, 10 % schneller/);
  assert.match(L.analyse(a, [a])[0].x, /zu wenig/);
});
test('Countdown', () => {
  assert.equal(L.countdown('2027-01-01', { date: '2027-01-11' }).days, 10);
  assert.equal(L.countdown('2026-12-23', {}).months, 9);
});
