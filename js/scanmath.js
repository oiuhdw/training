// Messungen aus Körperumrissen. Reine Rechenlogik.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };

// Zusammenhängende Strecke der Maske in einer Zeile, die x0 enthält; Ränder mit Zwischenwerten genau bestimmt.
export function run(mask, W, y, x0) {
  const at = (x) => mask[y * W + x]; x0 = Math.round(clamp(x0, 1, W - 2));
  if (at(x0) < 0.5) { let d = 1; while (d < W * 0.04 && at(x0 - d) < 0.5 && at(x0 + d) < 0.5) d++; if (at(x0 - d) >= 0.5) x0 -= d; else if (at(x0 + d) >= 0.5) x0 += d; else return null; }
  let a = x0, b = x0;
  while (a > 0 && at(a - 1) >= 0.5) a--;
  while (b < W - 1 && at(b + 1) >= 0.5) b++;
  const l = a > 0 ? a - (at(a) - 0.5) / Math.max(1e-6, at(a) - at(a - 1)) : 0, r = b < W - 1 ? b + (at(b) - 0.5) / Math.max(1e-6, at(b) - at(b + 1)) : W - 1;
  return { l, r, w: r - l };
}
export function bounds(mask, W, H) {
  let top = -1, bot = -1, l = W, r = 0; const need = Math.max(3, W * 0.012);
  for (let y = 0; y < H; y++) { let c = 0; for (let x = 0; x < W; x++) if (mask[y * W + x] >= 0.5) { c++; if (x < l) l = x; if (x > r) r = x; } if (c >= need) { if (top < 0) top = y; bot = y; } }
  return top < 0 ? null : { top, bot, l, r, h: bot - top + 1 };
}

// Ein Einzelbild: Landmarken in 0..1, Maske W×H. Alle Längen relativ zur Körperhöhe.
export function measureFrame(lm, mask, W, H) {
  const b = bounds(mask, W, H); if (!b || !lm) return null;
  const P = (i) => ({ x: lm[i].x * W, y: lm[i].y * H }), m = (i, j) => ({ x: (P(i).x + P(j).x) / 2, y: (P(i).y + P(j).y) / 2 });
  const sh = m(11, 12), hip = m(23, 24), kn = m(25, 26), T = hip.y - sh.y, turn = (P(11).x - P(12).x) / b.h;
  const cut = b.top <= 1 || b.bot >= H - 2 || b.l <= 0 && b.r >= W - 1;
  const row = (y, x) => run(mask, W, Math.round(clamp(y, 0, H - 1)), x)?.w ?? null;
  const at = (f) => ({ y: sh.y + f * T, x: sh.x + f * (hip.x - sh.x) });
  const torso = []; for (let f = 0.4; f <= 1.0; f += 0.04) { const p = at(f); torso.push(row(p.y, p.x)); }
  const hips = []; for (let f = 0.92; f <= 1.22; f += 0.04) { const p = at(f); hips.push(row(p.y, hip.x)); }
  const sho = []; for (let f = 0.02; f <= 0.2; f += 0.03) sho.push(row(at(f).y, sh.x));
  const th = [[23, 25], [24, 26]].map(([a, c]) => { const p = P(a), q = P(c); return row(p.y + 0.5 * (q.y - p.y), p.x + 0.5 * (q.x - p.x)); });
  return { turn, cut, b, h: b.h, torso: torso.map((x) => x && x / b.h), hips: hips.map((x) => x && x / b.h), shoulder: Math.max(...sho.map((x) => x || 0)) / b.h, thigh: th.every(Boolean) ? avg(th) / b.h : null };
}

// Drehung verstehen: breit (vorne) → schmal (Seite) → breit (hinten) → schmal (Seite) → breit (vorne).
// Bewusst ohne Vorzeichen, weil die Erkennung vorne und hinten verwechseln kann.
export function anchors(frames) {
  const t = frames.map((f) => (f ? Math.abs(f.turn) : null)), n = t.length, known = t.filter((x) => x != null);
  if (known.length < 12) return { error: 'Du warst zu selten vollständig im Bild. Stell das Handy weiter weg und achte auf gutes Licht.' };
  const sm = t.map((_, i) => { const xs = t.slice(Math.max(0, i - 1), i + 2).filter((x) => x != null); return xs.length ? med(xs) : null; });
  const max = [...known].sort((a, b) => a - b)[Math.floor(known.length * 0.9)], r = sm.map((x) => (x == null ? null : x / max));
  // Schmale Phasen sammeln; eine neue beginnt erst, wenn dazwischen deutlich breite Bilder lagen.
  const sides = []; let wide = false, seenWide = false;
  r.forEach((x, i) => { if (x == null) return; if (x > 0.8) wide = seenWide = true; else if (x < 0.35 && seenWide) { if (wide) sides.push(i); else if (x < r[sides.at(-1)]) sides[sides.length - 1] = i; wide = false; } });
  if (sides.length < 2 || !wide && r.at(-1) < 0.5) return { error: 'Ich konnte keine vollständige Drehung erkennen. Dreh dich langsam und gleichmäßig einmal ganz um dich selbst.' };
  const [s1, s2] = sides, full = (i) => r[i] > 0.96;
  let front = 0; for (let i = 0; i < s1; i++) if (full(i)) front = i;
  const mids = []; for (let i = s1 + 1; i < s2; i++) if (full(i)) mids.push(i);
  let end = n - 1; for (let i = s2 + 1; i < n; i++) if (full(i)) { end = i; break; }
  return { front, s1, back: mids.length ? Math.round(avg(mids)) : Math.round((s1 + s2) / 2), s2, end, max, sm };
}
// 24 Ansichten gleichmäßig über den Winkel verteilt.
export function viewIndices(a, count = 24) {
  const ks = [a.front, a.s1, a.back, a.s2, a.end];
  return Array.from({ length: count }, (_, i) => { const q = i / count * 4, k = Math.min(3, Math.floor(q)); return Math.round(ks[k] + (q - k) * (ks[k + 1] - ks[k])); });
}
export const ellipse = (w, d) => { const a = w / 2, b = d / 2, h = ((a - b) / (a + b)) ** 2; return Math.PI * (a + b) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h))); };

export function measure(frames, a, heightCm) {
  const ok = frames.map((f, i) => ({ f, i })).filter((x) => x.f && !x.f.cut && a.sm[x.i] != null);
  const fr = ok.filter((x) => Math.abs(a.sm[x.i]) > 0.93 * a.max).map((x) => x.f), si = ok.filter((x) => Math.abs(a.sm[x.i]) < 0.16 * a.max).map((x) => x.f);
  if (fr.length < 2 || si.length < 1) return { error: 'Nicht genug saubere Bilder von vorne und von der Seite. Dreh dich langsamer und bleib ganz im Bild.' };
  const H = heightCm, col = (xs, k, j) => { const v = xs.map((f) => f[k][j]).filter(Boolean); return v.length ? med(v) : null; };
  const pick = (k, best) => { // Taille = schmalste, Hüfte = breiteste Stelle von vorne; Tiefe auf gleicher Höhe
    let j = -1; const n = fr[0][k].length; for (let i = 0; i < n; i++) { const w = col(fr, k, i); if (w && (j < 0 || best(w, col(fr, k, j)))) j = i; }
    const w = col(fr, k, j), d = col(si, k, j); return w && d ? { w: w * H, d: d * H, c: ellipse(w * H, d * H) } : null;
  };
  const waist = pick('torso', (x, y) => x < y), hip = pick('hips', (x, y) => x > y), th = fr.map((f) => f.thigh).filter(Boolean);
  if (!waist || !hip || waist.c < 0.3 * H || waist.c > 0.9 * H) return { error: 'Der Umriss war nicht sauber zu erkennen. Hilfreich sind ein ruhiger Hintergrund, enge Kleidung und etwas Abstand zwischen Armen und Körper.' };
  const r = (x) => Math.round(x * 10) / 10;
  return { waist: r(waist.c), hip: r(hip.c), shoulder: r(med(fr.map((f) => f.shoulder)) * H), thigh: th.length ? r(med(th) * H) : null };
}

// Körperfett: mit Maßband die Navy-Formel, sonst RFM aus Größe und Taille. Beide nur für Erwachsene.
export function bodyFat({ sex, height, waist, tape }) {
  if (!sex) return null;
  const f = sex === 'f', lg = Math.log10;
  if (tape?.waist && tape?.neck && (!f || tape.hip)) {
    const x = f ? tape.waist + tape.hip - tape.neck : tape.waist - tape.neck; if (x <= 0) return null;
    const v = f ? 495 / (1.29579 - 0.35004 * lg(x) + 0.221 * lg(height)) - 450 : 495 / (1.0324 - 0.19077 * lg(x) + 0.15456 * lg(height)) - 450;
    return v > 2 && v < 60 ? { v, pm: 4, by: 'Maßband' } : null;
  }
  const w = tape?.waist || waist; if (!w) return null;
  const v = 64 - 20 * height / w + (f ? 12 : 0); return v > 2 && v < 60 ? { v, pm: tape?.waist ? 5 : 7, by: tape?.waist ? 'Maßband (nur Taille)' : 'Scan' } : null;
}
// Skelettmuskulatur ist grob 47 bis 56 % der fettfreien Masse.
export function masses(weight, bf) {
  if (!weight || !bf) return null;
  const lean = (p) => weight * (1 - clamp(p, 2, 65) / 100);
  return { lean: [lean(bf.v + bf.pm), lean(bf.v - bf.pm)], muscle: [lean(bf.v + bf.pm) * 0.47, lean(bf.v - bf.pm) * 0.56] };
}
// Unterschiede unterhalb dieser Werte (cm) können reine Messungenauigkeit sein.
export const TOL = { waist: 3, hip: 3, shoulder: 2, thigh: 1.5 };
export const change = (k, a, b) => (a == null || b == null ? null : { d: b - a, sure: Math.abs(b - a) >= TOL[k] });
