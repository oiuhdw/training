// Übungen, Krafttagebuch und Muskelbelastung. Reine Rechenlogik.
import { addDays, sportOf, minutes } from './logic.js';

export const MNAME = { shoulders: 'Schultern', chest: 'Brust', biceps: 'Bizeps', triceps: 'Trizeps', forearms: 'Unterarme', abs: 'Bauch', obliques: 'Seitlicher Bauch', traps: 'Oberer Rücken', lats: 'Breiter Rücken', lowerback: 'Unterer Rücken', glutes: 'Gesäß', quads: 'Vorderer Oberschenkel', adductors: 'Innerer Oberschenkel', hamstrings: 'Hinterer Oberschenkel', calves: 'Waden', shins: 'Schienbein' };

// [Name, Einheit, Hauptmuskeln, Hilfsmuskeln]; Einheit: wdh = Wiederholungen, m = Meter, s = Sekunden
const E = (n, u, a, b = '') => ({ n, u, a: a.split(' '), b: b ? b.split(' ') : [] });
export const EXERCISES = {
  squat: E('Kniebeuge', 'wdh', 'quads glutes', 'hamstrings adductors lowerback'),
  frontsquat: E('Frontkniebeuge', 'wdh', 'quads', 'glutes abs'),
  legpress: E('Beinpresse', 'wdh', 'quads glutes', 'hamstrings'),
  lunge: E('Ausfallschritte', 'wdh', 'quads glutes', 'hamstrings adductors'),
  deadlift: E('Kreuzheben', 'wdh', 'hamstrings glutes lowerback', 'traps forearms quads'),
  rdl: E('Rumänisches Kreuzheben', 'wdh', 'hamstrings glutes', 'lowerback'),
  hipthrust: E('Hip Thrust', 'wdh', 'glutes', 'hamstrings'),
  legcurl: E('Beinbeuger', 'wdh', 'hamstrings'),
  legext: E('Beinstrecker', 'wdh', 'quads'),
  adduction: E('Adduktoren-Maschine', 'wdh', 'adductors'),
  calf: E('Wadenheben', 'wdh', 'calves'),
  tibraise: E('Zehenheben (Schienbein)', 'wdh', 'shins'),
  bench: E('Bankdrücken', 'wdh', 'chest', 'triceps shoulders'),
  incline: E('Schrägbankdrücken', 'wdh', 'chest shoulders', 'triceps'),
  pushup: E('Liegestütze', 'wdh', 'chest', 'triceps shoulders abs'),
  fly: E('Butterfly', 'wdh', 'chest'),
  dip: E('Dips', 'wdh', 'triceps chest', 'shoulders'),
  ohp: E('Schulterdrücken', 'wdh', 'shoulders', 'triceps'),
  lateral: E('Seitheben', 'wdh', 'shoulders'),
  pullup: E('Klimmzüge', 'wdh', 'lats', 'biceps traps forearms'),
  pulldown: E('Latzug', 'wdh', 'lats', 'biceps'),
  row: E('Rudern mit Gewicht', 'wdh', 'lats traps', 'biceps lowerback'),
  facepull: E('Face Pull', 'wdh', 'traps shoulders'),
  curl: E('Bizepscurl', 'wdh', 'biceps', 'forearms'),
  pushdown: E('Trizepsdrücken', 'wdh', 'triceps'),
  crunch: E('Crunch', 'wdh', 'abs'),
  legraise: E('Beinheben', 'wdh', 'abs', 'obliques'),
  plank: E('Unterarmstütz', 's', 'abs', 'obliques lowerback'),
  sideplank: E('Seitstütz', 's', 'obliques', 'abs'),
  back: E('Rückenstrecker', 'wdh', 'lowerback', 'glutes hamstrings'),
  sledpush: E('Schlitten schieben', 'm', 'quads glutes', 'calves shoulders'),
  sledpull: E('Schlitten ziehen', 'm', 'lats hamstrings', 'biceps forearms glutes'),
  skierg: E('SkiErg', 'm', 'lats', 'triceps abs shoulders'),
  rower: E('Rudergerät', 'm', 'lats quads', 'hamstrings glutes traps'),
  burpee: E('Burpee Broad Jump', 'm', 'quads chest', 'shoulders calves glutes'),
  carry: E('Farmers Carry', 'm', 'forearms traps', 'obliques'),
  sandbag: E('Sandbag Lunges', 'm', 'quads glutes', 'hamstrings lowerback'),
  wallball: E('Wall Balls', 'wdh', 'quads shoulders', 'glutes triceps'),
};
export const UNIT = { wdh: 'Wdh.', m: 'Meter', s: 'Sek.' };
export const exercise = (id, own = {}) => EXERCISES[id] || own[id] || { n: 'Gelöschte Übung', u: 'wdh', a: [], b: [] };

export const validSet = (s) => s.n > 0;
export const setText = (s, u) => `${s.kg ? `${String(s.kg).replace('.', ',')} kg × ` : ''}${s.n}${u === 'wdh' ? '' : u === 'm' ? ' m' : ' s'}`;
// Geschätztes Maximum für eine Wiederholung (Epley), nur bis 12 Wiederholungen brauchbar.
export const oneRm = (s) => (s.kg > 0 && s.n > 0 && s.n <= 12 ? s.kg * (s.n === 1 ? 1 : 1 + s.n / 30) : null);

export function lastTime(lifts, id, before) {
  for (const d of Object.keys(lifts).filter((d) => d < before).sort().reverse()) {
    const sets = lifts[d].find((x) => x.ex === id)?.sets.filter(validSet);
    if (sets?.length) return { date: d, sets };
  }
  return null;
}
export function progress(lifts, id) {
  return Object.keys(lifts).sort().map((date) => {
    const sets = lifts[date].filter((x) => x.ex === id).flatMap((x) => x.sets).filter(validSet), rm = sets.map(oneRm).filter(Boolean);
    return sets.length ? { date, best: rm.length ? Math.max(...rm) : null, sets } : null;
  }).filter(Boolean);
}

// Geschätzte Reize je 60 Minuten, in „Sätzen“. Bewusst grob.
const ENDURANCE = {
  run: { calves: 4, quads: 3, hamstrings: 2, glutes: 2, shins: 1.5 },
  bike: { quads: 3, glutes: 2, hamstrings: 1, calves: 1 },
  swim: { lats: 4, shoulders: 3, triceps: 2, traps: 1.5, chest: 1, abs: 1 },
  hyrox: { quads: 5, glutes: 4, hamstrings: 2.5, lats: 3, shoulders: 3, calves: 2, forearms: 2, triceps: 1.5, chest: 1, abs: 2, traps: 2, lowerback: 1 },
};
export function muscleLoad(today, days, { activities, tags, lifts, own }) {
  const out = Object.fromEntries(Object.keys(MNAME).map((m) => [m, 0])), from = addDays(today, 1 - days);
  let missing = 0;
  const logged = (d) => (lifts[d] || []).some((x) => x.sets.some(validSet));
  for (const a of activities) {
    const d = a.start_date_local.slice(0, 10), s = sportOf(a, tags);
    if (d < from || d > today) continue;
    if (s === 'gym' && !logged(d)) missing++;
    if (s === 'hyrox' && logged(d)) continue; // das Tagebuch ist genauer als die Schätzung
    for (const [m, x] of Object.entries(ENDURANCE[s] || {})) out[m] += x * minutes(a) / 60;
  }
  for (const [d, items] of Object.entries(lifts)) {
    if (d < from || d > today) continue;
    for (const it of items) { const e = exercise(it.ex, own), n = it.sets.filter(validSet).length; e.a.forEach((m) => { out[m] += n; }); e.b.forEach((m) => { out[m] += n / 2; }); }
  }
  return { load: out, missing };
}
// Sätze pro Woche: unter 4 wenig, ab 10 viel.
export const loadLevel = (x) => (x < 1 ? 0 : x < 4 ? 1 : x < 10 ? 2 : 3);
export const LEVELS = ['kaum', 'wenig', 'gut', 'viel'];

export function weakSpots(load, sore = {}, n = 3) {
  return Object.keys(MNAME).filter((m) => !['shins', 'forearms', 'adductors'].includes(m) && loadLevel(load[m]) < 2 && !(sore[m] >= 3))
    .sort((a, b) => load[a] - load[b]).slice(0, n)
    .map((m) => ({ m, ex: Object.values(EXERCISES).filter((e) => e.a.includes(m)).slice(0, 2).map((e) => e.n) }));
}

const USES = { run: ['quads', 'hamstrings', 'calves', 'glutes', 'shins'], bike: ['quads', 'glutes', 'hamstrings'], swim: ['shoulders', 'lats', 'triceps'], hyrox: ['quads', 'glutes', 'hamstrings', 'shoulders', 'lats'], gym: [] };
export const soreConflict = (sport, sore = {}) => (USES[sport] || []).filter((m) => sore[m] >= 3);
