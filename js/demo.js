// Erfundene Beispieldaten, damit man die App ohne Konto ansehen kann.
import { addDays, weekday, iso } from './logic.js';
export function demo() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const t = iso(new Date()), activities = [], wellness = {}, checkins = {}, rpe = {}, details = {};
  let ctl = 28, atl = 28;
  const plan = [['Swim', 45, 1700, 128], ['Run', 52, 9100, 151], ['WeightTraining', 60, 0, 112], null, ['HighIntensityIntervalTraining', 58, 0, 156], ['Ride', 88, 41000, 136], ['Run', 58, 10400, 148]];
  for (let i = 60; i >= 0; i--) {
    const d = addDays(t, -i), p = plan[weekday(d)]; let load = 0;
    if (p && i > 0 && rnd() > 0.12) {
      const f = 0.88 + rnd() * 0.22, id = 'demo' + i, min = p[1] * f;
      load = Math.round(min * (p[3] / 160) ** 2);
      activities.unshift({ id, type: p[0], name: { Swim: 'Bahnschwimmen', Run: 'Lauf', WeightTraining: 'Krafttraining', HighIntensityIntervalTraining: 'Hyrox', Ride: 'Radfahrt' }[p[0]],
        start_date_local: `${d}T16:40:00`, moving_time: min * 60, distance: p[2] * f * (0.97 + rnd() * 0.06), average_heartrate: Math.round(p[3] + rnd() * 6 - 3), max_heartrate: p[3] + 24,
        icu_training_load: load, total_elevation_gain: p[2] > 5000 ? Math.round(rnd() * 200) : 0, icu_hr_zone_times: [0.22, 0.45, 0.2, 0.1, 0.03].map((z) => Math.round(z * min * 60)) });
      if (p[0] === 'Run') {
        const pts = Array.from({ length: 80 }, (_, k) => { const a = k / 79 * 6.283; return [51.2 + Math.sin(a) * 0.012 + Math.sin(a * 3) * 0.002, 6.8 + Math.cos(a) * 0.022 + Math.cos(a * 2) * 0.004]; });
        details[id] = { route: pts, splits: Array.from({ length: Math.floor(p[2] * f / 1000) }, () => 330 + rnd() * 24), drift: 3.4 };
      }
    }
    ctl += (load - ctl) / 42; atl += (load - atl) / 7;
    wellness[d] = { sleepSecs: (i ? 7.3 + rnd() * 1.1 - 0.5 : 7.1) * 3600, restingHR: i ? 49 + Math.round(rnd() * 3) : 50, hrv: 66 + rnd() * 10, ctl, atl };
  }
  checkins[t] = { fatigue: 3, soreness: 2, stress: 3, pain: 0, free: 60 };
  const lifts = {}, y = (i, items) => { lifts[addDays(t, -i)] = items; }, st = (kg, ...ns) => ns.map((n) => ({ kg, n }));
  for (const i of [30, 23, 16, 9, 2]) y(i, [{ ex: 'squat', sets: st(90 - i / 2, 8, 8, 6) }, { ex: 'bench', sets: st(62.5 - Math.round(i / 6) * 2.5, 8, 7, 7) }, { ex: 'row', sets: st(55, 10, 10, 9) }]);
  return { sore: { [t]: { quads: 4, chest: 2 } }, lifts, activities, wellness, checkins, rpe, details, lastSync: Date.now() };
}
