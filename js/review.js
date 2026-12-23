// Wochenrückblick, Kartenausschnitt und Text für den Coach. Reine Rechenlogik.
import * as L from './logic.js';
import * as K from './strength.js';

const inWeek = (mon, d) => { const n = L.daysBetween(mon, d); return n >= 0 && n < 7; };
export function reviewWeek(today) { const m = L.monday(today); return L.weekday(today) === 6 ? m : L.addDays(m, -7); } // sonntags schon die laufende Woche

export function weekReview(mon, S) {
  const acts = S.activities.filter((a) => inWeek(mon, a.start_date_local)), sports = {};
  for (const a of acts) { const s = L.sportOf(a, S.tags); (sports[s] ||= { n: 0, min: 0, dist: 0 }); sports[s].n++; sports[s].min += L.minutes(a); sports[s].dist += a.distance || 0; }
  const min = acts.reduce((x, a) => x + L.minutes(a), 0), sumLoad = (m) => S.activities.filter((a) => inWeek(m, a.start_date_local)).reduce((x, a) => x + L.loadOf(a, S.rpe).value, 0);
  const prev = [1, 2, 3, 4].map((i) => L.addDays(mon, -7 * i)).map((m) => ({ min: L.weekVolume(m, S.activities).total, load: sumLoad(m) })).filter((x) => x.min > 0);
  const avgOf = (m, k) => { const xs = L.weekDates(m).map((d) => L.dayValues(d, S.wellness, S.checkins)[k]).filter((x) => x != null); return xs.length >= 3 ? L.mean(xs) : null; };
  const rp = acts.map((a) => S.rpe[a.id]).filter(Boolean), load = sumLoad(mon), avgLoad = L.mean(prev.map((x) => x.load)), avgMin = L.mean(prev.map((x) => x.min));
  const r = { n: acts.length, min, sports, load, avgMin, loadChange: avgLoad ? Math.round((load / avgLoad - 1) * 100) : null, sleep: avgOf(mon, 'sleep'), rhr: avgOf(mon, 'rhr'), rhrBefore: avgOf(L.addDays(mon, -7), 'rhr'), hrv: avgOf(mon, 'hrv'),
    rpe: rp.length ? L.mean(rp) : null, planned: S.plans[mon] ? Object.keys(S.plans[mon].days).filter((d) => !acts.some((a) => a.start_date_local.startsWith(d))).length : null };
  const good = [], next = [];
  if (r.n >= 5) good.push(`${r.n} Einheiten geschafft.`); else if (r.n) good.push(`${r.n} ${r.n === 1 ? 'Einheit' : 'Einheiten'} im Kasten.`);
  if (r.sleep >= 7.5) good.push(`Im Schnitt ${L.fmtH(r.sleep)} geschlafen.`);
  if (r.rhr && r.rhrBefore && r.rhrBefore - r.rhr >= 2) good.push('Dein Ruhepuls ist gesunken.');
  if (r.sleep != null && r.sleep < 7) next.push(`Mehr Schlaf: Es waren im Schnitt nur ${L.fmtH(r.sleep)}.`);
  if (r.loadChange > 35 && prev.length >= 2) next.push(`Die Belastung lag ${r.loadChange} % über deinem Schnitt. Halte die nächste Woche ruhiger.`);
  if (r.rhr && r.rhrBefore && r.rhr - r.rhrBefore >= 4) next.push('Dein Ruhepuls war höher als in der Woche davor. Achte auf Erholung.');
  const miss = ['swim', 'run', 'bike', 'gym', 'hyrox'].filter((s) => !sports[s]);
  if (r.n && miss.length && miss.length < 5) next.push(`Nicht dabei: ${miss.map((s) => L.SPORTS[s].name).join(', ')}. Plane das zuerst ein.`);
  if (r.n && !rp.length) next.push('Trag nach dem Training ein, wie hart es war. Dann wird die Auswertung genauer.');
  if (r.n && !next.length) next.push('Weiter so, nichts Auffälliges.');
  return { ...r, good, next };
}

// Kacheln und Pfad für einen Ausschnitt von 320 × 180 Punkten.
export function mapView(pts, W = 320, H = 180, pad = 18) {
  const X = (lon) => (lon + 180) / 360, Y = (lat) => { const s = Math.sin(lat * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  const xs = pts.map((p) => X(p[1])), ys = pts.map((p) => Y(p[0])), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const fit = Math.log2(Math.min((W - 2 * pad) / Math.max(1e-9, x1 - x0), (H - 2 * pad) / Math.max(1e-9, y1 - y0)) / 256), z = Math.max(1, Math.min(16, Math.floor(fit)));
  const size = 256 * 2 ** z, left = (x0 + x1) / 2 * size - W / 2, top = (y0 + y1) / 2 * size - H / 2, tiles = [], max = 2 ** z;
  // Eine Stufe feiner laden und halb so groß zeigen, damit es auf dem Retina-Display scharf ist.
  for (let y = Math.floor(top / 128); y * 128 < top + H; y++) for (let x = Math.floor(left / 128); x * 128 < left + W; x++) if (y >= 0 && y < max * 2) tiles.push({ z: z + 1, x: ((x % (max * 2)) + max * 2) % (max * 2), y, l: (x * 128 - left) / W * 100, t: (y * 128 - top) / H * 100 });
  return { tiles, tw: 128 / W * 100, th: 128 / H * 100, path: xs.map((x, i) => [x * size - left, ys[i] * size - top]) };
}

export const foodOf = (d, S) => { const f = S.food[d]; if (f) return f; const w = S.wellness[d]; return w?.kcalConsumed > 0 ? { kcal: w.kcalConsumed, protein: w.protein, carbs: w.carbohydrates, fat: w.fatTotal } : null; };

export const COACH = { training: 'Trainings', health: 'Schlaf, Puls und HRV', feel: 'Check-ins und Muskelkater', strength: 'Krafttagebuch', food: 'Ernährung', body: 'Gewicht und Scan-Maße' };
// Bewusst ohne Namen der Einheiten, Orte, Strecken und Bilder.
export function coachText(q, S, use, today) {
  const o = [], f = (x) => (x == null ? '–' : L.fmt1(x)), days = (n) => Array.from({ length: n }, (_, i) => L.addDays(today, -i)), cd = L.countdown(today, S.race);
  o.push('Du bist mein Trainingscoach. Antworte auf Deutsch, verständlich und konkret. Sag ehrlich, wenn Daten fehlen oder unsicher sind. Bei starken oder anhaltenden Schmerzen rate mir zu ärztlicher Abklärung.', '',
    `Heute ist der ${today}. Ziel: Halbdistanz-Triathlon ${cd.exact ? `am ${S.race.date}` : 'voraussichtlich im September 2027'}, dazu Gym und Hyrox. Alles ist mir gleich wichtig, am meisten Sorgen machen mir Schwimmen und Laufen.`,
    `Zeit pro Tag (Mo bis So) in Minuten: ${S.free.join(', ')}. Vorhanden: Schwimmbad, Rennrad, Gym mit Schlitten, SkiErg und Rudergerät.`);
  if (use.training) {
    o.push('', 'Trainings der letzten 28 Tage (Datum, Sport, Dauer, Strecke, Tempo, Ø Puls, Belastung, Anstrengung 1–10):');
    const from = L.addDays(today, -28); for (const a of S.activities.filter((a) => a.start_date_local.slice(0, 10) >= from)) { const s = L.sportOf(a, S.tags); o.push(`- ${a.start_date_local.slice(0, 10)} ${L.SPORTS[s].name}, ${L.fmtMin(L.minutes(a))}, ${L.distText(a, s) || '–'}, ${L.paceText(a, s) || '–'}, ${a.average_heartrate ? Math.round(a.average_heartrate) : '–'}, ${Math.round(L.loadOf(a, S.rpe).value)}, ${S.rpe[a.id] || '–'}`); }
    const p = S.plans[L.monday(today)]?.days || {}, ds = Object.keys(p).filter((d) => d >= today).sort(); if (ds.length) o.push('Noch geplant: ' + ds.map((d) => `${d} ${L.SPORTS[p[d].sport].name} ${p[d].min} min`).join('; '));
  }
  if (use.health) { o.push('', 'Letzte 14 Tage (Datum: Schlaf in Stunden, Ruhepuls, HRV in ms):'); for (const d of days(14)) { const v = L.dayValues(d, S.wellness, S.checkins); if (v.sleep || v.rhr || v.hrv) o.push(`- ${d}: ${f(v.sleep)}, ${v.rhr ? Math.round(v.rhr) : '–'}, ${v.hrv ? Math.round(v.hrv) : '–'}`); } }
  if (use.feel) { o.push('', 'Check-ins (1 = gar nicht, 5 = sehr stark; Schmerzen 0–3):'); for (const d of days(10)) { const c = S.checkins[d], s = Object.entries(S.sore[d] || {}); if (c || s.length) o.push(`- ${d}: ${c ? `Müdigkeit ${c.fatigue}, Muskelkater ${c.soreness}, Stress ${c.stress}, Schmerzen ${c.pain}${c.painWhere ? ` (${c.painWhere})` : ''}` : ''}${s.length ? ` Muskeln: ${s.map(([m, v]) => `${K.MNAME[m]} ${v}/5`).join(', ')}` : ''}`); } }
  if (use.strength) { o.push('', 'Krafttraining der letzten 21 Tage:'); for (const d of Object.keys(S.lifts).filter((d) => d >= L.addDays(today, -21)).sort()) o.push(`- ${d}: ${S.lifts[d].map((x) => { const e = K.exercise(x.ex, S.own); return `${e.n} ${x.sets.filter(K.validSet).map((s) => K.setText(s, e.u)).join(', ')}`; }).join('; ')}`); }
  if (use.food) { o.push('', 'Ernährung (kcal, Eiweiß, Kohlenhydrate, Fett in g):'); for (const d of days(7)) { const x = foodOf(d, S); if (x) o.push(`- ${d}: ${[x.kcal, x.protein, x.carbs, x.fat].map((n) => (n ? Math.round(n) : '–')).join(', ')}`); } }
  if (use.body && S.scans.length) { o.push('', 'Körpermaße aus Scans in cm (grobe Schätzung):'); for (const s of S.scans.slice(-3)) o.push(`- ${s.date}: Gewicht ${s.weight || '–'} kg, Taille ${s.m.waist}, Hüfte ${s.m.hip}, Schulterbreite ${s.m.shoulder}`); }
  o.push('', `Meine Frage: ${q}`); return o.join('\n');
}
