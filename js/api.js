// Zugriff auf intervals.icu. Der Schlüssel geht ausschließlich an diese Adresse.
import { iso, addDays } from './logic.js';
const API = 'https://intervals.icu/api/v1';

export class ApiError extends Error { constructor(msg, kind) { super(msg); this.kind = kind; } }

async function get(path, key) {
  let res;
  try {
    res = await fetch(API + path, { headers: { Authorization: 'Basic ' + btoa('API_KEY:' + key) }, signal: AbortSignal.timeout(25000) });
  } catch (e) {
    if (!navigator.onLine) throw new ApiError('Keine Internetverbindung.', 'offline');
    if (e.name === 'TimeoutError') throw new ApiError('intervals.icu antwortet gerade nicht.', 'timeout');
    throw new ApiError('Der Browser konnte intervals.icu nicht abrufen (Netzwerk oder CORS).', 'cors');
  }
  if (res.status === 401 || res.status === 403) throw new ApiError('intervals.icu lehnt den Schlüssel ab. Prüfe, ob er vollständig kopiert ist.', 'auth');
  if (!res.ok) throw new ApiError(`intervals.icu meldet Fehler ${res.status}.`, 'http');
  return res.json();
}

const A_KEYS = ['id', 'type', 'name', 'start_date_local', 'distance', 'moving_time', 'elapsed_time', 'average_heartrate', 'max_heartrate',
  'icu_training_load', 'total_elevation_gain', 'icu_hr_zone_times', 'source'];
const W_KEYS = ['sleepSecs', 'sleepScore', 'restingHR', 'hrv', 'ctl', 'atl', 'weight', 'kcalConsumed', 'protein', 'carbohydrates', 'fatTotal'];
const pick = (o, ks) => Object.fromEntries(ks.filter((k) => o[k] != null).map((k) => [k, o[k]]));

export async function fetchActivities(key, days = 120) {
  const t = iso(new Date());
  const raw = await get(`/athlete/0/activities?oldest=${addDays(t, -days)}&newest=${addDays(t, 1)}`, key);
  // Über Strava importierte Einheiten liefert die Schnittstelle nur als leere Hülle.
  const list = raw.filter((a) => a.type && a.start_date_local).map((a) => pick(a, A_KEYS));
  return { list, hidden: raw.length - list.length };
}
export async function fetchWellness(key, days = 120) {
  const t = iso(new Date());
  const raw = await get(`/athlete/0/wellness?oldest=${addDays(t, -days)}&newest=${t}`, key);
  return Object.fromEntries(raw.map((w) => [w.id, pick(w, W_KEYS)]));
}
export const fetchStreams = (key, id) =>
  get(`/activity/${encodeURIComponent(id)}/streams.json?types=time,distance,heartrate,latlng`, key);

// Verbindungstest: jede Datenart einzeln, damit klar ist, was fehlt.
export async function runTest(key) {
  const out = [];
  let acts;
  try { acts = await fetchActivities(key, 30); out.push({ ok: true, t: 'Verbindung und Schlüssel', x: 'funktionieren' }); }
  catch (e) { return [{ ok: false, t: 'Verbindung', x: e.message, kind: e.kind }]; }
  out.push({ ok: acts.list.length > 0, t: 'Trainings', x: acts.list.length ? `${acts.list.length} in den letzten 30 Tagen` : acts.hidden ? `${acts.hidden} kommen über Strava und sind gesperrt. Verbinde Coros direkt.` : 'keine gefunden' });
  try {
    const w = Object.values(await fetchWellness(key, 14)), n = (k) => w.filter((d) => d[k] > 0).length;
    for (const [k, t] of [['sleepSecs', 'Schlaf'], ['restingHR', 'Ruhepuls'], ['hrv', 'HRV']])
      out.push({ ok: n(k) > 0, optional: k === 'hrv', t, x: n(k) ? `an ${n(k)} von 14 Tagen` : 'keine Werte gefunden' });
  } catch (e) { out.push({ ok: false, t: 'Schlaf und Ruhepuls', x: e.message }); }
  const gps = acts.list.find((a) => a.distance > 0 && /run|ride/i.test(a.type));
  if (gps) try {
    const s = await fetchStreams(key, gps.id);
    out.push({ ok: s.some((x) => x.type === 'heartrate'), t: 'Pulsverlauf', x: s.some((x) => x.type === 'heartrate') ? 'vorhanden' : 'fehlt' });
    out.push({ ok: s.some((x) => x.type === 'latlng'), optional: true, t: 'GPS-Strecke', x: s.some((x) => x.type === 'latlng') ? 'vorhanden' : 'fehlt bei der letzten Einheit' });
  } catch (e) { out.push({ ok: false, t: 'Verlaufsdaten', x: e.message }); }
  return out;
}
