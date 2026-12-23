// Passt die Figur grob an Scan-Maße an. Reine Rechenlogik; alle Längen relativ zur Körperhöhe.
import { ellipse } from './scanmath.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const BAND = 0.006;

// Breite und Tiefe des Rumpfs (ohne Arme) auf einer Höhe
function slice(pos, arm, y, arms = false) {
  let w = 0, z0 = 9, z1 = -9;
  for (let i = 0; i < arm.length; i++) { if (Math.abs(pos[i * 3 + 1] - y) > BAND || (!arms && arm[i] > 128)) continue; const x = Math.abs(pos[i * 3]), z = pos[i * 3 + 2]; if (x > w) w = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return { w: w * 2, d: z1 - z0 };
}
// Misst die Figur so, wie der Scan einen Menschen misst.
export function bodyMeasures(pos, arm) {
  let waist = null, hip = null, yW = 0, yH = 0;
  for (let y = 0.6; y <= 0.7; y += 0.01) { const s = slice(pos, arm, y); if (!waist || s.w < waist.w) { waist = s; yW = y; } }
  for (let y = 0.47; y <= 0.56; y += 0.01) { const s = slice(pos, arm, y); if (!hip || s.w > hip.w) { hip = s; yH = y; } }
  let a = 9, b = 0; for (let i = 0; i < arm.length; i++) if (Math.abs(pos[i * 3 + 1] - 0.39) < BAND && pos[i * 3] > 0) { a = Math.min(a, pos[i * 3]); b = Math.max(b, pos[i * 3]); }
  return { waist: ellipse(waist.w, waist.d), hip: ellipse(hip.w, hip.d), shoulder: slice(pos, arm, 0.79, true).w, thigh: b - a, yW, yH };
}
// scan: { height, waist, hip, shoulder, thigh } in cm
export function fitBody(pos, arm, scan) {
  if (!scan?.height) return pos;
  const m = bodyMeasures(pos, arm), r = (k, lo, hi) => (scan[k] ? clamp(scan[k] / scan.height / m[k], lo, hi) : 1);
  const W = r('waist', 0.84, 1.5), H = r('hip', 0.86, 1.4), S = r('shoulder', 0.88, 1.2), T = r('thigh', 0.84, 1.35), C = (S + Math.min(W, 1.3)) / 2;
  const pts = [[0, 1], [0.05, 1], [0.2, 1 + (T - 1) * 0.55], [0.28, 1 + (T - 1) * 0.4], [0.4, T], [m.yH, H], [m.yW, W], [0.74, C], [0.8, S], [0.845, 1 + (S - 1) * 0.3], [0.88, 1], [1.1, 1]];
  const scale = (y) => { let i = 0; while (i < pts.length - 2 && y > pts[i + 1][0]) i++; return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * ss(pts[i][0], pts[i + 1][0], y); };
  const out = new Float32Array(pos), xs = 0.107, dArm = xs * (S - 1), fat = 1 + (T - 1) * 0.35;
  for (let i = 0; i < arm.length; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], a = arm[i] / 255, s = scale(y), sg = Math.sign(x), leg = 1 - ss(0.38, 0.5, y), cx = sg * leg * (0.062 + 0.045 * (1 - clamp(y / 0.47, 0, 1)));
    out[i * 3] = x + (1 - a) * (x - cx) * (s - 1) + a * sg * (dArm + (fat - 1) * 0.004);
    out[i * 3 + 2] = z * (1 + (1 - a) * (s - 1) * 0.9);
  }
  return out;
}
