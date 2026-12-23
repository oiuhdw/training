// Reine Rechenlogik ohne Browser-Abhängigkeiten, damit sie testbar bleibt.

export const SPORTS = {
  swim: { name: 'Schwimmen', max: 60 },
  bike: { name: 'Rad', max: 180 },
  run: { name: 'Laufen', max: 90 },
  gym: { name: 'Gym', max: 75 },
  hyrox: { name: 'Hyrox', max: 75 },
  other: { name: 'Sonstiges', max: 60 },
};

const TYPE_MAP = [
  [/swim/i, 'swim'],
  [/ride|cycling|velomobile/i, 'bike'],
  [/run/i, 'run'],
  [/weight|strength/i, 'gym'],
  [/highintensity|hiit|crossfit|^workout$/i, 'hyrox'],
];
export const sportOf = (a, tags = {}) =>
  tags[a.id] || TYPE_MAP.find(([re]) => re.test(a.type || ''))?.[1] || 'other';

// ---------- Datum (immer lokale Zeit) ----------
const p2 = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const parse = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
export const weekday = (s) => (parse(s).getDay() + 6) % 7; // Montag = 0
export const monday = (s) => addDays(s, -weekday(s));
export const weekDates = (mon) => Array.from({ length: 7 }, (_, i) => addDays(mon, i));

const num = (x) => typeof x === 'number' && Number.isFinite(x);
const clamp = (x, a = 0, b = 100) => Math.min(b, Math.max(a, x));
export const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// ---------- Tageswerte ----------
// Von Hand eingetragene Werte gelten nur, solange die Uhr nichts geliefert hat.
export function dayValues(date, wellness = {}, checkins = {}) {
  const w = wellness[date] || {}, c = checkins[date] || {};
  const pos = (x) => (num(x) && x > 0 ? x : null);
  return {
    sleep: pos(w.sleepSecs) ? w.sleepSecs / 3600 : pos(c.sleep),
    rhr: pos(w.restingHR) ?? pos(c.rhr),
    hrv: pos(w.hrv),
    form: num(w.ctl) && num(w.atl) ? w.ctl - w.atl : null,
  };
}

export const MIN_BASE = 7;
export function baseline(date, key, wellness, checkins, days = 28) {
  const xs = [];
  for (let i = 1; i <= days; i++) {
    const v = dayValues(addDays(date, -i), wellness, checkins)[key];
    if (v != null) xs.push(v);
  }
  return xs.length >= MIN_BASE ? median(xs) : null;
}

// ---------- Bereitschaft ----------
// 50 = ein normaler Tag. Körpergefühl wiegt am stärksten. Fehlende Werte fallen raus,
// die übrigen Gewichte werden neu verteilt.
export function readiness(date, wellness = {}, checkins = {}) {
  const v = dayValues(date, wellness, checkins);
  const c = checkins[date];
  const base = {
    sleep: baseline(date, 'sleep', wellness, checkins),
    rhr: baseline(date, 'rhr', wellness, checkins),
    hrv: baseline(date, 'hrv', wellness, checkins),
  };
  const parts = [];
  const add = (label, weight, score) => parts.push({ label, weight, score: clamp(score) });
  const feel = (x) => 100 - (x - 1) * 25; // 1 = gar nicht, 5 = sehr stark

  if (c?.fatigue) add('Müdigkeit', 25, feel(c.fatigue));
  if (c?.soreness) add('Muskelkater', 15, feel(c.soreness));
  if (c?.stress) add('Stress', 10, feel(c.stress));
  if (v.sleep != null) {
    let s = 50 + 25 * (v.sleep - (base.sleep ?? 8));
    if (v.sleep < 6) s = Math.min(s, 30);
    add('Schlaf', 20, s);
  }
  if (v.rhr != null && base.rhr != null) add('Ruhepuls', 15, 50 - 8 * (v.rhr - base.rhr));
  if (v.hrv != null && base.hrv != null) add('HRV', 5, 50 + 150 * (v.hrv / base.hrv - 1));
  if (v.form != null) add('Form', 10, 50 + 2 * v.form);

  const total = parts.reduce((a, p) => a + p.weight, 0);
  // Nur die Form allein sagt nichts über heute aus.
  const usable = parts.some((p) => p.label !== 'Form');
  const score = usable ? Math.round(parts.reduce((a, p) => a + p.score * p.weight, 0) / total) : null;
  return { score, parts, values: v, base, provisional: !c?.fatigue };
}

// Vorschlag: 'voll' | 'locker' | 'pause'. Der Nutzer entscheidet immer selbst.
export function recommend(r, checkin) {
  const reasons = [];
  let level = r.score == null ? null : r.score >= 40 ? 'voll' : r.score >= 22 ? 'locker' : 'pause';
  const atMost = (l) => {
    const order = ['pause', 'locker', 'voll'];
    if (level == null || order.indexOf(l) < order.indexOf(level)) level = l;
  };
  const { sleep, rhr } = r.values;
  if (sleep != null && sleep < 6) { atMost('locker'); reasons.push(`nur ${fmtH(sleep)} geschlafen`); }
  if (rhr != null && r.base.rhr != null && rhr - r.base.rhr >= 6) {
    atMost('locker'); reasons.push(`Ruhepuls ${Math.round(rhr - r.base.rhr)} Schläge über normal`);
  }
  if (checkin?.fatigue >= 4) reasons.push('du fühlst dich müde');
  if (checkin?.soreness >= 4) reasons.push('starker Muskelkater');
  if (checkin?.stress >= 4) reasons.push('viel Stress');
  if (checkin?.pain === 2) { atMost('locker'); reasons.push('spürbare Schmerzen'); }
  if (checkin?.pain >= 3) { atMost('pause'); reasons.push('starke Schmerzen'); }
  return { level, reasons, pain: checkin?.pain >= 2 };
}

// ---------- Belastung ----------
export const minutes = (a) => (a.moving_time || a.elapsed_time || 0) / 60;
export function loadOf(a, rpe = {}) {
  if (num(a.icu_training_load) && a.icu_training_load > 0) return { value: a.icu_training_load, estimated: false };
  const r = rpe[a.id];
  return { value: Math.round(r ? minutes(a) * r * 0.2 : minutes(a) * 0.8), estimated: true };
}

// Fitness (42 Tage) und Ermüdung (7 Tage): Werte von intervals.icu, sonst selbst gerechnet.
export function loadSeries(today, days, wellness, activities, rpe) {
  const start = addDays(today, -119), perDay = {};
  for (const a of activities) {
    const d = a.start_date_local.slice(0, 10);
    perDay[d] = (perDay[d] || 0) + loadOf(a, rpe).value;
  }
  let ctl = 0, atl = 0;
  const out = [];
  for (let i = 0; i < 120; i++) {
    const d = addDays(start, i), w = wellness[d], x = perDay[d] || 0;
    ctl += (x - ctl) * (1 - Math.exp(-1 / 42));
    atl += (x - atl) * (1 - Math.exp(-1 / 7));
    if (num(w?.ctl) && num(w?.atl)) { ctl = w.ctl; atl = w.atl; }
    out.push({ date: d, ctl, atl, load: x });
  }
  return out.slice(-days);
}

export function weekVolume(mon, activities) {
  const days = weekDates(mon).map((date) => ({ date, min: 0 }));
  for (const a of activities) {
    const i = daysBetween(mon, a.start_date_local);
    if (i >= 0 && i < 7) days[i].min += minutes(a);
  }
  return { days, total: days.reduce((s, d) => s + d.min, 0) };
}

// ---------- Wochenplan ----------
const HARD = new Set(['hyrox', 'gym']);
const RACE_FALLBACK = '2027-09-15';

export const weekIndex = (mon) => Math.floor(daysBetween('2026-01-05', mon) / 7);
export const isDeload = (mon) => ((weekIndex(mon) % 4) + 4) % 4 === 3;

// Jede Sportart einmal; die sechste Einheit wechselt wochenweise zwischen Laufen und Schwimmen.
export function weekTargets(mon, count = 6) {
  const extra = weekIndex(mon) % 2 === 0 ? 'run' : 'swim';
  return ['swim', 'run', 'bike', 'hyrox', 'gym', extra].slice(0, count);
}

function permutations(items, n, visit, picked = [], used = new Set()) {
  if (picked.length === n) return visit(picked);
  const seen = new Set();
  items.forEach((x, i) => {
    if (used.has(i) || seen.has(x)) return;
    seen.add(x); used.add(i); picked.push(x);
    permutations(items, n, visit, picked, used);
    picked.pop(); used.delete(i);
  });
}

// free: Minuten je Wochentag [Mo..So]. overrides: {datum: minuten}
export function buildWeek({ mon, from, free, overrides = {}, count = 6, activities = [], tags = {} }) {
  const dates = weekDates(mon);
  const minsOn = (d) => overrides[d] ?? free[weekday(d)];
  const done = dates.map((d) => activities.filter((a) => a.start_date_local.slice(0, 10) === d).map((a) => sportOf(a, tags)));
  const todo = weekTargets(mon, count);
  for (const s of done.flat()) { const i = todo.indexOf(s); if (i >= 0) todo.splice(i, 1); }

  const open = dates.filter((d, i) => d >= from && minsOn(d) >= 30 && !done[i].length);
  // Ein Tag pro Woche bleibt frei. Hat die Woche keinen freien Tag mehr, wird eine Einheit weniger geplant.
  const alreadyFree = dates.some((d, i) => !done[i].length && (d < from || minsOn(d) < 30));
  const n = Math.min(todo.length, Math.max(0, open.length - (alreadyFree ? 0 : 1)));
  const cut = todo.slice(0, n); // die Reihenfolge der Ziele ist die Priorität
  const slots = [...cut, ...Array(open.length - n).fill(null)];

  let best = null, bestScore = -Infinity;
  permutations(slots, open.length, (perm) => {
    const byDate = {};
    dates.forEach((d, i) => { byDate[d] = done[i][0] || null; });
    open.forEach((d, i) => { byDate[d] = perm[i]; });
    let s = 0;
    for (const d of open) {
      const sp = byDate[d], m = minsOn(d);
      if (!sp) { s -= m / 60; continue; }
      s += Math.min(m, SPORTS[sp].max) / 60 * (sp === 'bike' ? 3 : sp === 'run' ? 1.5 : 1);
    }
    for (let i = 1; i < 7; i++) {
      const a = byDate[dates[i - 1]], b = byDate[dates[i]];
      if (a && a === b) s -= 4;
      if (HARD.has(a) && HARD.has(b)) s -= 4;
      if (HARD.has(a) && b === 'run') s -= 1.5;
    }
    if (s > bestScore) { bestScore = s; best = { ...byDate }; }
  });

  const longest = longestRun(from, activities, tags);
  const days = {};
  for (const d of open) {
    const sp = best?.[d];
    if (!sp) continue;
    let min = Math.min(minsOn(d), SPORTS[sp].max);
    if (sp === 'run') min = Math.min(min, runCap(longest));
    if (isDeload(mon)) min *= 0.8;
    days[d] = { sport: sp, min: Math.max(20, Math.round(min / 5) * 5) };
  }
  return days;
}

export function longestRun(today, activities, tags) {
  const from = addDays(today, -28);
  const xs = activities.filter((a) => sportOf(a, tags) === 'run' && a.start_date_local.slice(0, 10) >= from).map(minutes);
  return xs.length ? Math.max(...xs) : null;
}
// Höchstens etwa 10 % länger als der längste Lauf der letzten 4 Wochen.
export const runCap = (longest) => (longest == null ? 60 : Math.max(30, longest * 1.1));

export function sessionText({ sport, min }, mon) {
  const v = ((weekIndex(mon) % 2) + 2) % 2;
  const main = Math.max(10, min - 20);
  const T = {
    swim: [
      ['Technik', `200 m einschwimmen, 6 × 50 m Technik (z. B. Faustschwimmen, Abschlagen), danach ruhige 100er mit 20 s Pause bis ${min} min.`],
      ['Ausdauer', `200 m einschwimmen, dann 4–6 × 200 m gleichmäßig mit 30 s Pause, locker ausschwimmen. Insgesamt ${min} min.`],
    ],
    run: [
      ['Lockerer Dauerlauf', `${min} min so ruhig, dass du in ganzen Sätzen reden kannst.`],
      ['Lauf mit Tempowechsel', `10 min locker, dann ${Math.max(3, Math.min(6, Math.floor(main / 6)))} × 3 min zügig mit 3 min Trab, 10 min locker. Etwa ${min} min.`],
    ],
    bike: [
      ['Grundlage', `${min} min gleichmäßig und locker, hohe Trittfrequenz.`],
      ['Grundlage mit Druck', `15 min locker, 3 × 8 min kräftig mit 4 min locker, Rest ruhig. ${min} min.`],
    ],
    gym: [
      ['Ganzkörper A', `Aufwärmen, dann je 3 × 6–10: Kniebeuge, Bankdrücken, Rudern, Rumpf. Immer 2 Wiederholungen übrig lassen. ${min} min.`],
      ['Ganzkörper B', `Aufwärmen, dann je 3 × 6–10: Kreuzheben, Schulterdrücken, Klimmzüge, Ausfallschritte. Immer 2 Wiederholungen übrig lassen. ${min} min.`],
    ],
    hyrox: [
      ['Stationen', `10 min aufwärmen, 3–4 Runden: 500 m SkiErg, Schlitten schieben, 500 m Rudern, 20 Ausfallschritte. Pausen nach Bedarf. ${min} min.`],
      ['Laufen und Stationen', `10 min aufwärmen, 3–4 Runden: 800 m Laufen, danach abwechselnd SkiErg, Schlitten, Wall Balls. ${min} min.`],
    ],
    other: [['Freie Einheit', `${min} min nach Gefühl.`], ['Freie Einheit', `${min} min nach Gefühl.`]],
  };
  const [title, text] = T[sport][v];
  return { title, text };
}

export const EASY_TEXT = {
  swim: 'Nur ruhiges Schwimmen mit viel Technik, keine Intervalle.',
  run: 'Ganz lockerer Lauf, bei schweren Beinen Gehpausen einbauen.',
  bike: 'Locker rollen, kein Druck auf dem Pedal.',
  gym: 'Beweglichkeit und Technik, etwa halbes Gewicht, nichts bis zur Erschöpfung.',
  hyrox: 'Statt Stationen: locker auf Rudergerät oder SkiErg.',
  other: 'Locker bewegen, zum Beispiel spazieren.',
};

// ---------- Wettkampf ----------
export function countdown(today, race) {
  if (race?.date) return { days: daysBetween(today, race.date), exact: true };
  return { months: Math.max(0, Math.round(daysBetween(today, RACE_FALLBACK) / 30.4)), exact: false };
}
export function raceHint(today, race, free) {
  const days = daysBetween(today, race?.date || RACE_FALLBACK);
  return days > 0 && days <= 110 && Math.max(...free) < 150
    ? 'Dein Wettkampf rückt näher. Plane jetzt an einzelnen Tagen 2,5–3 Stunden für lange Rad- und Koppeleinheiten ein.' : null;
}

// ---------- Trainingsanalyse ----------
export const speed = (a) => (a.distance > 0 && minutes(a) > 0 ? a.distance / (minutes(a) * 60) : null);

export function analyse(a, activities, tags = {}, rpe = {}, detail = null) {
  const sport = sportOf(a, tags), day = a.start_date_local.slice(0, 10), from = addDays(day, -42);
  const prev = activities.filter((b) => b.id !== a.id && sportOf(b, tags) === sport &&
    b.start_date_local < a.start_date_local && b.start_date_local.slice(0, 10) >= from);
  const notes = [], N = SPORTS[sport].name;
  if (prev.length < 3) notes.push({ t: 'Vergleich', x: `Noch zu wenig ${N}-Einheiten in den letzten 6 Wochen (${prev.length}). Ab 3 vergleiche ich mit deinem Schnitt.` });
  else {
    const m = minutes(a), avgM = mean(prev.map(minutes)), dm = Math.round((m / avgM - 1) * 100);
    const parts = [Math.abs(dm) < 10 ? 'Dauer wie üblich' : `${Math.abs(dm)} % ${dm > 0 ? 'länger' : 'kürzer'} als dein Schnitt`];
    if (['run', 'bike', 'swim'].includes(sport) && speed(a)) {
      const sp = prev.map(speed).filter(Boolean);
      if (sp.length >= 3) {
        const ds = Math.round((speed(a) / mean(sp) - 1) * 100);
        parts.push(Math.abs(ds) < 3 ? 'Tempo wie üblich' : `${Math.abs(ds)} % ${ds > 0 ? 'schneller' : 'langsamer'}`);
      }
    }
    notes.push({ t: 'Vergleich', x: parts.join(', ') + '.' });
    // Tempo pro Herzschlag nur fürs Laufen: Rad und Wasser hängen zu stark von Wind, Gelände und Messung ab.
    if (sport === 'run' && speed(a) && a.average_heartrate) {
      const eff = (b) => speed(b) / b.average_heartrate;
      const xs = prev.filter((b) => speed(b) && b.average_heartrate).map(eff);
      if (xs.length >= 3) {
        const de = Math.round((eff(a) / mean(xs) - 1) * 100);
        notes.push({ t: 'Tempo pro Herzschlag', x: Math.abs(de) < 3 ? 'Wie üblich: gleiches Tempo bei gleichem Puls.'
          : de > 0 ? `${de} % besser als dein Schnitt. Du läufst bei gleichem Puls schneller.`
          : `${-de} % schwächer als dein Schnitt. Das kann an Müdigkeit, Hitze, Wind oder Höhenmetern liegen.` });
      }
    }
  }
  if (detail?.drift != null) {
    const d = detail.drift;
    notes.push({ t: 'Puls im Verlauf', x: d < 5 ? `Stabil (${fmt1(d)} % Drift). Die Ausdauer hat für dieses Tempo gereicht.`
      : `Der Puls ist bei gleichem Tempo gestiegen (${fmt1(d)} % Drift). Für einen lockeren Tag war es eher zu schnell oder zu lang.` });
  }
  const r = rpe[a.id], z = a.icu_hr_zone_times;
  if (r && z?.length) {
    const tot = z.reduce((x, y) => x + y, 0), low = (z[0] || 0) + (z[1] || 0);
    if (tot && r >= 7 && low / tot > 0.7) notes.push({ t: 'Gefühl und Puls', x: 'Es fühlte sich hart an, obwohl der Puls meist niedrig war. Achte auf Schlaf und Erholung.' });
    if (tot && r <= 4 && low / tot < 0.4) notes.push({ t: 'Gefühl und Puls', x: 'Es fühlte sich leicht an, obwohl der Puls hoch war. Prüfe, ob die Uhr eng genug saß.' });
  }
  return notes;
}

// Rohdaten in kleine, speicherbare Werte umrechnen.
export function digestStreams(streams) {
  const get = (t) => streams.find((s) => s.type === t);
  const time = get('time')?.data, dist = get('distance')?.data, hr = get('heartrate')?.data;
  const out = { route: null, splits: [], drift: null };

  const ll = get('latlng');
  if (ll?.data?.length) {
    const pts = Array.isArray(ll.data[0]) ? ll.data : ll.data.map((lat, i) => [lat, ll.data2?.[i]]);
    const ok = pts.filter((p) => p && num(p[0]) && num(p[1]));
    if (ok.length > 10) {
      const step = Math.max(1, Math.floor(ok.length / 250));
      out.route = ok.filter((_, i) => i % step === 0 || i === ok.length - 1);
    }
  }
  if (time?.length && dist?.length) {
    let t0 = time[0], km = 1;
    for (let i = 0; i < dist.length; i++) if (dist[i] >= km * 1000) { out.splits.push(time[i] - t0); t0 = time[i]; km++; }
  }
  if (time?.length && dist?.length && hr?.length && time.at(-1) - time[0] >= 2400) {
    const at = (s) => time.findIndex((t) => t - time[0] >= s);
    const a = at(600), z = time.length - 1, mid = at(600 + (time[z] - time[0] - 600) / 2);
    const part = (i, j) => {
      const h = hr.slice(i, j).filter((x) => x > 0);
      return h.length ? { v: (dist[j] - dist[i]) / (time[j] - time[i]), h: mean(h) } : null;
    };
    const p1 = part(a, mid), p2_ = part(mid, z);
    // Nur bei gleichmäßigem Tempo aussagekräftig, sonst misst man Intervalle statt Drift.
    const s = out.splits, steady = s.length >= 4 && Math.max(...s) / Math.min(...s) < 1.25;
    if (p1?.v > 0 && p2_?.v > 0 && steady) out.drift = Math.max(0, (1 - (p2_.v / p2_.h) / (p1.v / p1.h)) * 100);
  }
  return out;
}

// ---------- Anzeige ----------
export const fmt1 = (x) => x.toFixed(1).replace('.', ',');
export const fmtH = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${p2(m % 60)}`; };
export const fmtMin = (m) => { m = Math.round(m); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}:${p2(m % 60)} h`; };
export const mmss = (s) => { s = Math.round(s); return `${Math.floor(s / 60)}:${p2(s % 60)}`; };
export function paceText(a, sport) {
  const v = speed(a);
  if (!v) return null;
  if (sport === 'run') return `${mmss(1000 / v)} /km`;
  if (sport === 'swim') return `${mmss(100 / v)} /100 m`;
  if (sport === 'bike') return `${fmt1(v * 3.6)} km/h`;
  return null;
}
export const distText = (a, sport) => !a.distance ? null : sport === 'swim' ? `${Math.round(a.distance)} m` : `${fmt1(a.distance / 1000)} km`;
