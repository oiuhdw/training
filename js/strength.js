// Übungen, Krafttagebuch und Muskelbelastung. Reine Rechenlogik.
import { addDays, sportOf, minutes, SPORTS } from './logic.js';

// Einzelne Muskeln der 3D-Figur, zusammengefasst zu Gruppen.
export const GROUPS = {
  shoulders: ['Schultern', { frontdelt: 'Vordere Schulter', sidedelt: 'Seitliche Schulter', reardelt: 'Hintere Schulter' }],
  chest: ['Brust', { upperchest: 'Obere Brust', lowerchest: 'Untere Brust' }],
  arms: ['Arme', { biceps: 'Bizeps', triceps: 'Trizeps', forearms: 'Unterarme' }],
  abs: ['Bauch', { upperabs: 'Oberer Bauch', lowerabs: 'Unterer Bauch', obliques: 'Seitlicher Bauch' }],
  back: ['Rücken', { traps: 'Nacken', midback: 'Mittlerer Rücken', lats: 'Breiter Rücken', lowerback: 'Unterer Rücken' }],
  glutes: ['Gesäß', { glutes: 'Großer Gesäßmuskel', sideglute: 'Seitliches Gesäß' }],
  quads: ['Vorderer Oberschenkel', { quadmid: 'Oberschenkel vorne Mitte', quadouter: 'Oberschenkel vorne außen', quadinner: 'Oberschenkel vorne innen' }],
  hamstrings: ['Hinterer Oberschenkel', { hamouter: 'Oberschenkel hinten außen', haminner: 'Oberschenkel hinten innen' }],
  legs: ['Weitere Beinmuskeln', { adductors: 'Innerer Oberschenkel', calves: 'Obere Wade', soleus: 'Untere Wade', shins: 'Schienbein' }],
};
export const MNAME = Object.assign({}, ...Object.values(GROUPS).map((g) => g[1]));
// Kürzel für mehrere Muskeln; die alten Namen aus früheren Versionen bleiben damit gültig.
const SHORT = { shoulders: 'frontdelt sidedelt reardelt', chest: 'upperchest lowerchest', abs: 'upperabs lowerabs', quads: 'quadmid quadouter quadinner', hamstrings: 'hamouter haminner', calf: 'calves soleus' };
export const parts = (m) => (SHORT[m] ? SHORT[m].split(' ') : [m]);
export const groupOf = (m) => Object.keys(GROUPS).find((g) => m in GROUPS[g][1]);
// Muskeln, die sinnvoll gemeinsam bewertet werden (Bizeps und Trizeps zum Beispiel nicht)
export const siblings = (m) => Object.keys(SHORT).map(parts).find((p) => p.includes(m)) || [m];
const SNAME = { shoulders: 'Schultern', chest: 'Brust', abs: 'Bauch', quads: 'Vorderer Oberschenkel', hamstrings: 'Hinterer Oberschenkel', calf: 'Waden' };
export const siblingName = (m) => SNAME[Object.keys(SHORT).find((k) => parts(k).includes(m))];
// Namen einer Liste; vollständige Gruppen werden zusammengefasst.
export function names(ms) { const left = new Set(ms), out = []; for (const m of ms) { if (!left.has(m)) continue; const s = siblings(m); if (s.length > 1 && s.every((x) => left.has(x))) { s.forEach((x) => left.delete(x)); out.push(siblingName(m)); } else { left.delete(m); out.push(MNAME[m]); } } return out; }
// „Brust 3/5, Bizeps 2/5“, stärkster Muskelkater zuerst
export const soreText = (sore = {}) => [5, 4, 3, 2, 1].flatMap((v) => names(Object.keys(sore).filter((m) => sore[m] === v)).map((n) => `${n} ${v}/5`)).join(', ');
// Einträge aus der ersten Version (ganze Brust usw.) auf die einzelnen Muskeln übertragen. Mehrfach aufrufbar.
export function upgrade(S) {
  if (S.muscles >= 2) return false;
  for (const d of Object.keys(S.sore)) { const o = {}; for (const [m, v] of Object.entries(S.sore[d])) for (const p of m === 'calves' ? parts('calf') : m === 'traps' ? ['traps', 'midback'] : parts(m)) if (MNAME[p]) o[p] = v; S.sore[d] = o; }
  S.muscles = 2; return true;
}

// [Name, Einheit, Hauptmuskeln, Hilfsmuskeln]; Einheit: wdh = Wiederholungen, m = Meter, s = Sekunden
const list = (t) => (t ? t.split(' ').flatMap(parts) : []);
const E = (n, u, a, b = '') => { const x = list(a); return { n, u, a: x, b: list(b).filter((m) => !x.includes(m)) }; };
export const EXERCISES = {
  squat: E('Kniebeuge', 'wdh', 'quads glutes', 'hamstrings adductors lowerback'),
  frontsquat: E('Frontkniebeuge', 'wdh', 'quads', 'glutes abs'),
  legpress: E('Beinpresse', 'wdh', 'quads glutes', 'hamstrings'),
  lunge: E('Ausfallschritte', 'wdh', 'quads glutes', 'hamstrings adductors sideglute'),
  deadlift: E('Kreuzheben', 'wdh', 'hamstrings glutes lowerback', 'traps midback forearms quads'),
  rdl: E('Rumänisches Kreuzheben', 'wdh', 'hamstrings glutes', 'lowerback'),
  hipthrust: E('Hip Thrust', 'wdh', 'glutes', 'hamstrings'),
  legcurl: E('Beinbeuger', 'wdh', 'hamstrings'),
  legext: E('Beinstrecker', 'wdh', 'quads'),
  adduction: E('Adduktoren-Maschine', 'wdh', 'adductors'),
  abduction: E('Abduktoren-Maschine', 'wdh', 'sideglute'),
  calf: E('Wadenheben im Stehen', 'wdh', 'calves', 'soleus'),
  seatedcalf: E('Wadenheben im Sitzen', 'wdh', 'soleus', 'calves'),
  tibraise: E('Zehenheben (Schienbein)', 'wdh', 'shins'),
  bench: E('Bankdrücken', 'wdh', 'lowerchest', 'upperchest triceps frontdelt'),
  incline: E('Schrägbankdrücken', 'wdh', 'upperchest frontdelt', 'lowerchest triceps'),
  pushup: E('Liegestütze', 'wdh', 'chest', 'triceps frontdelt abs'),
  fly: E('Butterfly', 'wdh', 'chest'),
  dip: E('Dips', 'wdh', 'triceps lowerchest', 'frontdelt'),
  ohp: E('Schulterdrücken', 'wdh', 'frontdelt sidedelt', 'triceps upperchest'),
  lateral: E('Seitheben', 'wdh', 'sidedelt'),
  reversefly: E('Reverse Butterfly', 'wdh', 'reardelt', 'midback'),
  shrug: E('Schulterheben (Shrugs)', 'wdh', 'traps', 'forearms'),
  pullup: E('Klimmzüge', 'wdh', 'lats', 'biceps midback forearms'),
  pulldown: E('Latzug', 'wdh', 'lats', 'biceps'),
  row: E('Rudern mit Gewicht', 'wdh', 'lats midback', 'biceps reardelt lowerback'),
  facepull: E('Face Pull', 'wdh', 'reardelt midback', 'traps'),
  curl: E('Bizepscurl', 'wdh', 'biceps', 'forearms'),
  pushdown: E('Trizepsdrücken', 'wdh', 'triceps'),
  crunch: E('Crunch', 'wdh', 'upperabs', 'lowerabs'),
  legraise: E('Beinheben', 'wdh', 'lowerabs', 'upperabs obliques'),
  plank: E('Unterarmstütz', 's', 'abs', 'obliques lowerback'),
  sideplank: E('Seitstütz', 's', 'obliques', 'abs sideglute'),
  back: E('Rückenstrecker', 'wdh', 'lowerback', 'glutes hamstrings'),
  sledpush: E('Schlitten schieben', 'm', 'quads glutes', 'calf frontdelt'),
  sledpull: E('Schlitten ziehen', 'm', 'lats hamstrings', 'biceps forearms glutes'),
  skierg: E('SkiErg', 'm', 'lats', 'triceps abs shoulders'),
  rower: E('Rudergerät', 'm', 'lats quads', 'hamstrings glutes midback'),
  burpee: E('Burpee Broad Jump', 'm', 'quads chest', 'frontdelt calf glutes'),
  carry: E('Farmers Carry', 'm', 'forearms traps', 'obliques sideglute'),
  sandbag: E('Sandbag Lunges', 'm', 'quads glutes', 'hamstrings lowerback'),
  wallball: E('Wall Balls', 'wdh', 'quads frontdelt sidedelt', 'glutes triceps'),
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
  run: { calf: 4, quads: 3, hamstrings: 2, glutes: 2, sideglute: 1.5, shins: 1.5 },
  bike: { quads: 3, glutes: 2, hamstrings: 1, calf: 1 },
  swim: { lats: 4, shoulders: 3, triceps: 2, midback: 1.5, chest: 1, abs: 1 },
  hyrox: { quads: 5, glutes: 4, hamstrings: 2.5, lats: 3, shoulders: 3, calf: 2, forearms: 2, triceps: 1.5, chest: 1, abs: 2, midback: 2, lowerback: 1 },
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
    for (const [m, x] of Object.entries(ENDURANCE[s] || {})) for (const p of parts(m)) out[p] += x * minutes(a) / 60;
  }
  for (const [d, items] of Object.entries(lifts)) {
    if (d < from || d > today) continue;
    for (const it of items) { const e = exercise(it.ex, own), n = it.sets.filter(validSet).length; e.a.flatMap(parts).forEach((m) => { out[m] += n; }); e.b.flatMap(parts).forEach((m) => { out[m] += n / 2; }); }
  }
  return { load: out, missing };
}
// Sätze pro Woche: unter 4 wenig, ab 10 viel.
export const loadLevel = (x) => (x < 1 ? 0 : x < 4 ? 1 : x < 10 ? 2 : 3);
export const LEVELS = ['kaum', 'wenig', 'gut', 'viel'];

// Wann und womit wurde ein Muskel zuletzt trainiert? Tagebuch geht vor Ausdauer-Schätzung.
export function lastTrained(m, today, { activities, tags, lifts, own }) {
  let best = null; const take = (date, by) => { if (date <= today && (!best || date > best.date)) best = { date, by }; };
  for (const [d, items] of Object.entries(lifts)) for (const it of items) { const e = exercise(it.ex, own); if (it.sets.some(validSet) && [...e.a, ...e.b].flatMap(parts).includes(m)) take(d, e.n); }
  for (const a of activities) { const s = sportOf(a, tags), e = ENDURANCE[s]; if (e && Object.keys(e).flatMap(parts).includes(m)) take(a.start_date_local.slice(0, 10), SPORTS[s].name); }
  return best;
}

// Je Muskelgruppe höchstens ein Vorschlag, und zwar der am wenigsten trainierte Teil.
export function weakSpots(load, sore = {}, n = 3) {
  const seen = new Set(), out = [];
  for (const m of Object.keys(MNAME).filter((x) => !['shins', 'forearms', 'adductors', 'soleus', 'sideglute'].includes(x)).sort((a, b) => load[a] - load[b])) {
    const s = siblings(m); if (seen.has(s[0])) continue; seen.add(s[0]);
    if (loadLevel(load[m]) < 2 && !s.some((x) => sore[x] >= 3)) out.push({ m, ex: Object.values(EXERCISES).filter((e) => e.a.includes(m)).slice(0, 2).map((e) => e.n) });
  }
  return out.slice(0, n);
}

const USES = { run: 'quads hamstrings calf glutes sideglute shins', bike: 'quads glutes hamstrings', swim: 'shoulders lats triceps', hyrox: 'quads glutes hamstrings shoulders lats', gym: '' };
export const soreConflict = (sport, sore = {}) => list(USES[sport]).filter((m) => sore[m] >= 3);
