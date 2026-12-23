import * as L from './logic.js';
import * as store from './store.js';
import * as K from './strength.js';
import { setupExtras } from './extras.js';
import { foodOf, weekReview, reviewWeek } from './review.js';
import { setupScan } from './scan.js';
import { setupBody } from './bodyview.js';
import { fetchActivities, fetchWellness, fetchStreams, runTest } from './api.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const today = () => L.iso(new Date());
const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const dateText = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => L.parse(d).toLocaleDateString('de-DE', o);
const LEVEL = { voll: 'Training', locker: 'Locker', pause: 'Pause' };

// Diese Felder landen in Speicher und Datensicherung. Der Schlüssel liegt getrennt und nie im Backup.
const DEFAULTS = { activities: [], wellness: {}, checkins: {}, rpe: {}, tags: {}, details: {}, plans: {}, choice: {}, race: {}, sore: {}, lifts: {}, own: {}, scans: [], profile: {}, food: {}, tiles: {}, map: false, muscles: 0, free: [60, 60, 60, 60, 60, 90, 90], count: 6, dim: 100, lastSync: 0 };
const S = structuredClone(DEFAULTS);
let key = null, demo = false, tab = 'home', planMon = null, busy = false, syncError = null, hidden = 0, photoUrl = null;

const save = (...ks) => Promise.all(ks.map((k) => store.set(k, S[k]))).catch(() => toast('Speichern hat nicht geklappt. Ist der Speicher voll?'));
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }

// ---------- Abgleich ----------
async function sync(manual) {
  if (!key || demo || busy) return;
  if (!manual && Date.now() - S.lastSync < 6e5) return;
  busy = true; syncError = null; render();
  try {
    const [a, w] = await Promise.all([fetchActivities(key), fetchWellness(key)]);
    const cut = L.addDays(today(), -120), first = !S.lastSync;
    S.activities = [...a.list, ...S.activities.filter((x) => x.start_date_local.slice(0, 10) < cut)].sort((x, y) => (x.start_date_local < y.start_date_local ? 1 : -1));
    Object.assign(S.wellness, w); hidden = a.hidden; S.lastSync = Date.now();
    if (first) for (const m of Object.keys(S.plans)) if (!S.plans[m].edited) delete S.plans[m];
    await save('activities', 'wellness', 'lastSync', 'plans');
    if (manual) toast('Aktualisiert');
  } catch (e) { syncError = e.message; if (manual) toast(e.message); }
  busy = false; render();
  const last = S.activities[0];
  if (last && !syncError) loadDetail(last).then((d) => d && tab === 'home' && render());
}
async function loadDetail(a) {
  if (S.details[a.id]) return S.details[a.id];
  if (!key || demo) return null;
  try { S.details[a.id] = L.digestStreams(await fetchStreams(key, a.id)); await save('details'); return S.details[a.id]; } catch { return null; }
}

// ---------- Plan ----------
function plan(mon) {
  if (S.plans[mon]) return S.plans[mon];
  const t = today(), from = t > mon ? t : mon, overrides = {};
  for (const d of L.weekDates(mon)) if (S.checkins[d]?.free != null) overrides[d] = S.checkins[d].free;
  S.plans[mon] = { days: L.buildWeek({ mon, from, free: S.free, overrides, count: S.count, activities: S.activities, tags: S.tags }), edited: false };
  save('plans'); return S.plans[mon];
}
const actsOn = (d) => S.activities.filter((a) => a.start_date_local.slice(0, 10) === d);
function todaySession() {
  const t = today(), s = plan(L.monday(t)).days[t], f = S.checkins[t]?.free;
  if (!s) return null;
  const min = Math.min(s.min, f ?? s.min);
  return min >= 15 ? { ...s, min } : { ...s, min: 0 };
}

// ---------- Bausteine ----------
const tileHead = (t, p = '') => `<div class="row"><h2>${t}</h2>${p ? `<span class="pill">${p}</span>` : ''}</div>`;
function ring(score) {
  const c = 2 * Math.PI * 88;
  return `<div class="ring"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="88" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="13"/>
  ${score == null ? '' : `<circle cx="100" cy="100" r="88" fill="none" stroke="#f3f6ff" stroke-width="13" stroke-linecap="round" stroke-dasharray="${c * score / 100} ${c}"/>`}</svg>
  <div><b>${score ?? '–'}</b><p class="fine">von 100</p></div></div>`;
}
const delta = (v, b, f) => (b == null ? '' : ` <i>${v - b >= 0 ? '+' : '−'}${f(Math.abs(v - b))}</i>`);
function stats(r) {
  const v = r.values, b = r.base, x = (l, val) => `<div class="stat"><span>${l}</span><span>${val}</span></div>`;
  return x('Schlaf', v.sleep == null ? '<i>fehlt noch</i>' : L.fmtH(v.sleep) + delta(v.sleep, b.sleep, (d) => `${Math.round(d * 60)} min`))
    + x('Ruhepuls', v.rhr == null ? '<i>fehlt noch</i>' : `${Math.round(v.rhr)}${delta(v.rhr, b.rhr, (d) => String(Math.round(d)))}`)
    + (v.hrv == null ? '' : x('HRV', `${Math.round(v.hrv)} ms${delta(v.hrv, b.hrv, (d) => String(Math.round(d)))}`))
    + (v.form == null ? '' : x('Form', `${v.form >= 0 ? '+' : '−'}${L.fmt1(Math.abs(v.form))} <i>${v.form > 5 ? 'frisch' : v.form < -15 ? 'stark belastet' : 'ausgeglichen'}</i>`));
}
// Sagt, ob nur heute etwas fehlt oder ob von der Uhr grundsätzlich nichts ankommt.
function missing(t) {
  if (!key || !S.lastSync) return '';
  const w = S.wellness[t] || {}, gone = [['sleepSecs', 'Schlaf'], ['restingHR', 'Ruhepuls']].filter(([k]) => !(w[k] > 0));
  if (!gone.length) return '';
  const never = gone.filter(([k]) => !Array.from({ length: 14 }, (_, i) => S.wellness[L.addDays(t, -i)]?.[k]).some((x) => x > 0));
  const names = (xs) => xs.map(([, n]) => n).join(' und ');
  return `<p class="fine" style="margin-top:10px">${never.length ? `${names(never)}: In den letzten 14 Tagen kam nichts an. Prüfe bei intervals.icu, ob bei Coros die Wellness-Daten eingeschaltet sind.`
    : `${names(gone)} von heute ${gone.length > 1 ? 'sind' : 'ist'} noch nicht da. Öffne die Coros-App und tippe später auf den Pfeil ↻ oben, oder trag es im Check-in ein.`}</p>`;
}
function loadChart(series, h = 120) {
  const W = 320, max = Math.max(10, ...series.flatMap((p) => [p.ctl, p.atl])) * 1.1, n = series.length - 1;
  const X = (i) => 5 + i / n * (W - 10), Y = (v) => h - 4 - v / max * (h - 10);
  const line = (k) => series.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p[k]).toFixed(1)}`).join('');
  const end = (k, c) => `<circle cx="${X(n)}" cy="${Y(series[n][k])}" r="4" fill="${c}" stroke="#1b2538" stroke-width="2"/>`;
  return `<svg class="chart" data-load viewBox="0 0 ${W} ${h}" role="img" aria-label="Fitness ${Math.round(series[n].ctl)}, Ermüdung ${Math.round(series[n].atl)}">
    <line x1="0" x2="${W}" y1="${h - 3}" y2="${h - 3}" stroke="rgba(255,255,255,.2)"/>
    <path d="${line('ctl')}L${X(n)} ${h - 4}L${X(0)} ${h - 4}Z" fill="rgba(243,246,255,.1)"/>
    <path d="${line('atl')}" fill="none" stroke="#7c93ff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><path d="${line('ctl')}" fill="none" stroke="#f3f6ff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${end('atl', '#7c93ff')}${end('ctl', '#f3f6ff')}<line data-cross y1="0" y2="${h - 3}" stroke="rgba(255,255,255,.5)" visibility="hidden"/></svg>`;
}
const loadLegend = (p) => `<div class="legend"><span><i style="background:#f3f6ff"></i>Fitness ${Math.round(p.ctl)}</span><span><i style="background:#7c93ff"></i>Ermüdung ${Math.round(p.atl)}</span></div>`;
function routeSvg(pts) {
  const k = Math.cos(pts[0][0] * Math.PI / 180), xs = pts.map((p) => p[1] * k), ys = pts.map((p) => -p[0]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, s = Math.min(280 / (w || 1e-6), 120 / (h || 1e-6));
  const q = xs.map((x, i) => [(320 - w * s) / 2 + (x - x0) * s, (150 - h * s) / 2 + (ys[i] - y0) * s]);
  return `<svg class="route" viewBox="0 0 320 150" role="img" aria-label="Verlauf der Strecke"><path d="M${q.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}" fill="none" stroke="#f3f6ff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${q[0][0]}" cy="${q[0][1]}" r="4.5" fill="#7c93ff" stroke="#16233e" stroke-width="2"/></svg>`;
}
const routeView = (pts) => (S.map ? extras.mapHtml(pts) : routeSvg(pts));
const actLine = (a) => { const s = L.sportOf(a, S.tags); return [L.distText(a, s), L.fmtMin(L.minutes(a)), L.paceText(a, s), a.average_heartrate && `${Math.round(a.average_heartrate)} bpm`].filter(Boolean).join(' · '); };

// ---------- Heute ----------
function home() {
  const t = today(), c = S.checkins[t], r = L.readiness(t, S.wellness, S.checkins), rec = L.recommend(r, c), choice = S.choice[t];
  const mood = r.score == null ? 'Guten Tag.' : r.score >= 60 ? 'Du bist <span>gut erholt.</span>' : r.score >= 40 ? 'Erholung <span>passt.</span>' : r.score >= 22 ? 'Heute <span>eher ruhig.</span>' : 'Dein Körper <span>braucht Pause.</span>';
  const mon = L.monday(t), vol = L.weekVolume(mon, S.activities);
  const prev = [1, 2, 3, 4].map((i) => L.weekVolume(L.addDays(mon, -7 * i), S.activities).total).filter(Boolean), avg = L.mean(prev);
  const max = Math.max(60, ...vol.days.map((d) => d.min)), series = L.loadSeries(t, 14, S.wellness, S.activities, S.rpe), last = S.activities[0];
  const cd = L.countdown(t, S.race), hint = L.raceHint(t, S.race, S.free), noAnswer = r.provisional && r.score != null;

  const f = foodOf(t, S), sc = S.scans.at(-1), wk = weekReview(reviewWeek(t), S);
  const tiles = {
    ready: `<section class="tile ready">${tileHead('Bereitschaft', r.score == null ? 'Check-in fehlt' : noAnswer ? 'Vorläufig' : 'Heute')}${ring(r.score)}
    <p class="fine" style="text-align:center;margin-bottom:12px">50 ist ein normaler Tag für dich.</p>${stats(r)}
    <button class="btn full ${c ? '' : 'main'}" style="margin-top:14px" data-act="checkin">${c ? 'Check-in ändern' : 'Check-in machen'}</button>
    ${missing(t)}${r.score != null ? '<button class="btn full" style="margin-top:8px" data-act="why">Wie kommt die Zahl zustande?</button>' : ''}</section>`,
    today: suggestion(rec, choice),
    volume: `<button class="tile" data-act="volume">${tileHead('Wochenumfang', avg && vol.total ? `Schnitt ${L.fmtMin(avg)}` : '')}
    <p class="big" style="margin-top:8px">${L.fmt1(vol.total / 60)} <small>Std. diese Woche</small></p>
    <div class="bars" aria-hidden="true">${vol.days.map((d, i) => `<span style="height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center" class="fine ${d.date === t ? 'on' : ''}"><i class="${d.min ? '' : 'zero'}" style="height:${d.min / max * 78}px"></i>${WD[i]}</span>`).join('')}</div></button>`,
    load: `<button class="tile" data-act="load">${tileHead('Trainingslast', '14 Tage')}${loadChart(series)}${loadLegend(series.at(-1))}</button>`,
    last: last ? `<button class="tile" data-act="activity" data-id="${esc(last.id)}">${tileHead('Letztes Training', dateText(last.start_date_local, { weekday: 'short', day: 'numeric', month: 'short' }))}
    ${S.details[last.id]?.route ? routeView(S.details[last.id].route) : ''}<p style="margin-top:10px;font-size:19px">${esc(last.name || L.SPORTS[L.sportOf(last, S.tags)].name)}</p><p class="sub">${actLine(last)}</p>${S.rpe[last.id] ? '' : '<p class="fine" style="margin-top:8px">Tippen: Analyse ansehen und Anstrengung eintragen</p>'}</button>`
    : `<section class="tile">${tileHead('Letztes Training')}<p class="sub" style="margin-top:10px">Noch keine Trainings geladen.</p></section>`,
    muscles: muscleTile(),
    body: sc && scan.locked() ? `<button class="tile" data-act="scanView">${tileHead('Körperwerte', 'Gesperrt')}<p class="sub" style="margin-top:10px">Tippen, um mit deinem Code zu entsperren</p></button>` : sc ? `<button class="tile" data-act="scanView">${tileHead('Körperwerte', dateText(sc.date, { day: 'numeric', month: 'short' }))}<p class="big" style="margin-top:8px">${sc.weight ? String(sc.weight).replace('.', ',') : L.fmt1(sc.m.waist)} <small>${sc.weight ? 'kg' : 'cm Taille'}</small></p><p class="sub">Taille ≈ ${L.fmt1(sc.m.waist)} cm · Hüfte ≈ ${L.fmt1(sc.m.hip)} cm</p></button>` : '',
    food: `<button class="tile" data-act="food">${tileHead('Ernährung', 'Heute')}${f ? `<p class="big" style="margin-top:8px">${f.kcal ? Math.round(f.kcal).toLocaleString('de-DE') : '–'} <small>kcal</small></p><p class="sub">${[['Eiweiß', f.protein], ['Kohlenhydrate', f.carbs], ['Fett', f.fat]].filter((x) => x[1]).map((x) => `${x[0]} ${Math.round(x[1])} g`).join(' · ')}</p>` : '<p class="sub" style="margin-top:10px">Tippen, um Werte aus Yazio einzutragen</p>'}</button>`,
    review: wk.n ? `<button class="tile" data-act="review">${tileHead('Wochenrückblick', `ab ${dateText(reviewWeek(t), { day: 'numeric', month: 'short' })}`)}<p style="font-size:19px;margin-top:10px">${wk.n} Einheiten, ${L.fmtMin(wk.min)}</p><p class="sub">${wk.next[0]}</p></button>` : '',
    race: `<button class="tile" data-act="race">${tileHead('Halbdistanz', S.race.date ? dateText(S.race.date, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Datum offen')}
    <p class="big" style="margin-top:8px">${cd.exact ? Math.max(0, cd.days) : `≈ ${cd.months}`} <small>${cd.exact ? 'Tage' : 'Monate'}</small></p><p class="sub">${esc(S.race.name || 'voraussichtlich September 2027')}</p>${hint ? `<p class="sub warn" style="margin-top:8px">${hint}</p>` : ''}</button>`,
  };

  return `<header class="row"><p class="sub">${dateText(t, { weekday: 'short', day: 'numeric', month: 'long' })}</p><span class="row"><button class="btn" style="white-space:nowrap" data-act="coach">Coach fragen</button><button class="btn" style="width:46px;padding:0;font-size:20px" data-act="sync" ${busy || !key ? 'disabled' : ''} aria-label="${busy ? 'Daten werden geladen' : 'Daten aktualisieren'}">${busy ? '…' : '↻'}</button></span></header>
  <h1>${mood}<br>${r.score == null ? 'Wie geht es dir?' : `Bereitschaft ${r.score}.`}</h1>
  ${syncError ? `<p class="sub warn">${esc(syncError)}</p>` : ''}
  <div class="grid home">${extras.order().filter((k) => !extras.hidden().includes(k)).map((k) => tiles[k]).join('')}</div>
  <button class="btn full" style="margin-top:14px" data-act="arrange">Kacheln anordnen</button>`;
}
function muscleTile() {
  const s = Object.entries(S.sore[today()] || {}).sort((a, b) => b[1] - a[1]), weak = K.weakSpots(body.load().load, S.sore[today()]);
  return `<button class="tile" data-act="tab" data-v="body">${tileHead('Muskeln', '7 Tage')}<p style="font-size:19px;margin-top:10px">${weak.length ? `Mehr für ${weak.map((w) => K.MNAME[w.m]).join(', ')}` : 'Alles gut verteilt'}</p><p class="sub">${s.length ? `Muskelkater: ${K.soreText(Object.fromEntries(s))}` : 'Kein Muskelkater markiert'}</p></button>`;
}
function suggestion(rec, choice) {
  const s = todaySession(), done = actsOn(today()), level = choice || rec.level;
  const mon = L.monday(today());
  let body;
  if (done.length) body = `<p style="font-size:19px;margin-top:10px">Erledigt: ${done.map((a) => esc(L.SPORTS[L.sportOf(a, S.tags)].name)).join(', ')}</p><p class="sub">Stark. Trag bei „Letztes Training“ ein, wie hart es war.</p>`;
  else if (!s) body = '<p style="font-size:19px;margin-top:10px">Heute ist frei geplant.</p><p class="sub">Erholung gehört zum Training. Im Plan kannst du trotzdem etwas eintragen.</p>';
  else if (!s.min) body = '<p style="font-size:19px;margin-top:10px">Heute keine Zeit.</p><p class="sub">Die geplante Einheit kannst du im Plan auf einen anderen Tag legen.</p>';
  else if (level === 'pause') body = `<p style="font-size:19px;margin-top:10px">Pause statt ${L.SPORTS[s.sport].name}</p><p class="sub">Die Einheit kannst du im Plan auf einen anderen Tag legen.</p>`;
  else if (level === 'locker') { const m = Math.max(20, Math.round(s.min * 0.7 / 5) * 5); body = `<p style="font-size:19px;margin-top:10px">${L.SPORTS[s.sport].name} locker, ${m} min</p><p class="sub">${L.EASY_TEXT[s.sport]}</p>`; }
  else { const x = L.sessionText(s, mon); body = `<p style="font-size:19px;margin-top:10px">${L.SPORTS[s.sport].name}, ${s.min} min</p><p class="sub"><strong>${x.title}.</strong> ${x.text}</p>`; }
  const why = rec.level && !done.length ? `<p class="sub" style="margin-top:12px">Mein Vorschlag: <strong>${LEVEL[rec.level]}</strong>${rec.reasons.length ? ` (${rec.reasons.join(', ')})` : ''}. Du entscheidest:</p>
    <div class="seg" style="margin-top:8px" role="group" aria-label="Deine Entscheidung">${Object.entries(LEVEL).map(([k, n]) => `<button data-act="choose" data-v="${k}" aria-pressed="${level === k}">${n}</button>`).join('')}</div>` : '';
  const hurt = s?.min && level !== 'pause' && !done.length ? K.soreConflict(s.sport, S.sore[today()]) : [];
  const sore = hurt.length ? `<p class="sub warn" style="margin-top:10px">Achtung, Muskelkater: ${K.names(hurt).join(', ')}. Halte es dort locker oder tausche den Tag im Plan.</p>` : '';
  const pain = rec.pain ? '<p class="sub warn" style="margin-top:10px">Belaste die schmerzende Stelle nicht. Wenn es stark ist, anhält oder wiederkommt, lass es ärztlich ansehen.</p>' : '';
  return `<section class="tile">${tileHead('Heute', choice ? 'Von dir gewählt' : '')}${body}${sore}${why}${pain}${(s?.sport === 'gym' || s?.sport === 'hyrox') && level !== 'pause' ? `<button class="btn full" style="margin-top:10px" data-act="lift" data-v="${today()}">Übungen eintragen</button>` : ''}</section>`;
}

// ---------- Plan ----------
function planView() {
  const t = today(), cur = L.monday(t); planMon ??= cur;
  const p = plan(planMon), sum = Object.values(p.days).reduce((a, d) => a + d.min, 0);
  return `<div class="narrow"><p class="sub">${planMon === cur ? 'Diese Woche' : 'Nächste Woche'} · ab ${dateText(planMon, { day: 'numeric', month: 'long' })}</p><h1>${Object.keys(p.days).length} Einheiten <span>geplant.</span></h1>
  <p class="sub">Zusammen ${L.fmtMin(sum)}.${L.isDeload(planMon) ? ' Das ist eine ruhigere Woche, damit dein Körper aufholen kann.' : ''}</p>
  <div class="seg" style="margin-top:18px"><button data-act="week" data-v="${cur}" aria-pressed="${planMon === cur}">Diese Woche</button><button data-act="week" data-v="${L.addDays(cur, 7)}" aria-pressed="${planMon !== cur}">Nächste Woche</button></div>
  <section class="tile" style="margin-top:12px;padding-block:6px">${L.weekDates(planMon).map((d) => {
    const s = p.days[d], done = actsOn(d);
    const main = done.length ? `<strong>${done.map((a) => L.SPORTS[L.sportOf(a, S.tags)].name).join(', ')}</strong><p>${L.fmtMin(done.reduce((x, a) => x + L.minutes(a), 0))} trainiert</p>`
      : s ? `<strong>${L.SPORTS[s.sport].name}</strong><p>${L.sessionText(s, planMon).title}</p>` : '<strong>Frei</strong><p>Erholung</p>';
    const right = done.length ? '<span class="ok">✓ erledigt</span>' : s ? (d < t ? '<span class="fine">offen</span>' : `${s.min} min`) : '';
    return `<button class="day ${d === t ? 'today' : ''}" data-act="${done.length ? 'activity' : 'editDay'}" data-id="${done.length ? esc(done[0].id) : d}"><span class="d">${WD[L.weekday(d)]}<b>${L.parse(d).getDate()}</b></span><span>${main}</span><span class="sub">${right}</span></button>`;
  }).join('')}</section>
  <button class="btn full" style="margin-top:12px" data-act="replan">Woche neu planen</button>
  <p class="fine" style="margin-top:12px">Tippe auf einen Tag, um Sportart oder Dauer zu ändern. Jede Sportart kommt einmal vor, die sechste Einheit wechselt zwischen Laufen und Schwimmen.</p></div>`;
}

// ---------- Trainings ----------
function training() {
  return `<div class="narrow"><p class="sub">Alle Einheiten</p><h1>Deine <span>Trainings.</span></h1>
  <button class="btn main full" style="margin-top:8px" data-act="review">Wochenrückblick ansehen</button>
  ${hidden ? `<p class="sub warn">${hidden} Einheiten kommen über Strava und dürfen nicht gelesen werden. Verbinde Coros direkt mit intervals.icu.</p>` : ''}
  <section class="tile" style="margin-top:18px;padding-block:6px">${S.activities.slice(0, 60).map((a) => `<button class="day" data-act="activity" data-id="${esc(a.id)}"><span class="d">${dateText(a.start_date_local, { month: 'short' })}<b>${L.parse(a.start_date_local).getDate()}</b></span>
    <span><strong>${L.SPORTS[L.sportOf(a, S.tags)].name}</strong><p>${actLine(a)}</p></span><span class="fine">${S.rpe[a.id] ? `${S.rpe[a.id]}/10` : '›'}</span></button>`).join('') || '<p class="sub" style="padding:14px 0">Noch keine Trainings. Verbinde intervals.icu unter „Mehr“.</p>'}</section></div>`;
}

// ---------- Mehr ----------
const minOpts = (v) => [0, 30, 45, 60, 75, 90, 120, 150, 180].map((m) => `<option value="${m}" ${m === v ? 'selected' : ''}>${m}</option>`).join('');
function more() {
  return `<div class="narrow stack"><h1>Einstellungen</h1>
  <section class="tile stack">${tileHead('Coros über intervals.icu', key ? 'Verbunden' : 'Nicht verbunden')}
    ${key ? `<p class="sub">Zuletzt aktualisiert: ${S.lastSync ? new Date(S.lastSync).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : 'noch nie'}</p><div class="two"><button class="btn" data-act="test">Testen</button><button class="btn danger" data-act="disconnect">Trennen</button></div>` : '<button class="btn main full" data-act="connect">Verbinden</button>'}</section>
  <section class="tile stack">${tileHead('Freie Zeit in Minuten')}<div class="week7">${WD.map((d, i) => `<label>${d}<select data-free="${i}">${minOpts(S.free[i])}</select></label>`).join('')}</div>
    <div><p class="sub" style="margin-bottom:8px">Einheiten pro Woche</p><div class="seg" role="group" aria-label="Einheiten pro Woche">${[4, 5, 6].map((n) => `<button data-act="count" data-v="${n}" aria-pressed="${S.count === n}">${n}</button>`).join('')}</div></div></section>
  <section class="tile stack">${tileHead('Hintergrund')}<p class="sub">Dein Foto bleibt auf diesem Gerät.</p><div class="two"><label class="btn" style="margin:0">Foto wählen<input type="file" accept="image/*" id="photo" hidden></label><button class="btn" data-act="noPhoto" ${photoUrl ? '' : 'disabled'}>Entfernen</button></div>
    <div><label for="dim">Abdunkeln</label><input type="range" id="dim" min="30" max="130" value="${S.dim}"></div></section>
  <section class="tile stack">${tileHead('Startseite und Karte')}<button class="btn full" data-act="arrange">Kacheln anordnen</button>${S.map ? '<button class="btn full" data-act="mapOff">Karten ausschalten</button>' : '<p class="sub">Die Karte schaltest du bei einem Lauf mit GPS ein.</p>'}</section>
  <section class="tile stack">${tileHead('Datensicherung')}<p class="sub">Deine Eingaben liegen nur auf diesem Gerät. Sichere sie ab und zu in „Dateien“. Foto, Scan-Bilder und Schlüssel sind nicht enthalten.</p>
    <div class="two"><button class="btn" data-act="export">Sichern</button><label class="btn" style="margin:0">Laden<input type="file" accept="application/json,.json" id="import" hidden></label></div></section>
  <section class="tile stack">${tileHead('Alles löschen')}<p class="sub">Entfernt sämtliche Daten der App von diesem Gerät. Bei intervals.icu bleibt alles erhalten.</p><button class="btn danger full" data-act="wipe">Daten löschen …</button></section>
  <p class="fine">Bereitschaft und Vorschläge sind eine Orientierung aus einfachen Regeln, keine medizinische Beurteilung.</p></div>`;
}
const welcome = () => `<div class="narrow stack"><p class="sub">Willkommen</p><h1>Dein Training, <span>klar erklärt.</span></h1>
  <section class="tile stack"><p>Verbinde einmal intervals.icu, damit Trainings, Schlaf und Ruhepuls von deiner Coros hier ankommen.</p>
  <button class="btn main full" data-act="connect">Verbinden und testen</button><button class="btn full" data-act="demo">Mit Beispieldaten ansehen</button><button class="btn full" data-act="skip">Ohne Verbindung starten</button></section>
  ${matchMedia('(display-mode: standalone)').matches || !/iPhone|iPad/.test(navigator.userAgent) ? '' : '<section class="tile"><h2>Erst auf den Homescreen legen</h2><p class="sub" style="margin-top:8px">Tippe in Safari auf Teilen und dann auf „Zum Home-Bildschirm“. Öffne die App danach von dort. Safari und Homescreen-App speichern getrennt, sonst müsstest du alles zweimal eingeben.</p></section>'}</div>`;

// ---------- Fenster ----------
const sheet = $('#sheet');
function openSheet(title, html) {
  sheet.innerHTML = `<div class="row" style="margin-bottom:16px"><h3 id="st">${title}</h3><button class="x" data-act="close" aria-label="Schließen">×</button></div><div class="stack">${html}</div>`;
  sheet.setAttribute('aria-labelledby', 'st'); if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0;
}
let draft = {};
const scale = (k, q, a, b, opts = [1, 2, 3, 4, 5]) => `<div role="group" aria-label="${q}"><p style="font-weight:500;margin-bottom:8px">${q}</p><div class="seg">${opts.map((o) => { const [v, n] = Array.isArray(o) ? o : [o, o]; return `<button data-act="draft" data-k="${k}" data-v="${v}" aria-pressed="${draft[k] === v}">${n}</button>`; }).join('')}</div>${a ? `<div class="ends"><span>${a}</span><span>${b}</span></div>` : ''}</div>`;
function checkin() {
  const t = today(), w = S.wellness[t] || {};
  openSheet('Wie geht es dir?', scale('fatigue', 'Müdigkeit', 'hellwach', 'völlig müde') + scale('soreness', 'Muskelkater', 'keiner', 'sehr stark') + '<p class="fine" style="margin-top:6px">Welcher Muskel? Das markierst du im Bereich „Körper“.</p>' + scale('stress', 'Stress und Schule', 'entspannt', 'sehr viel')
    + scale('pain', 'Schmerzen oder Verletzung', '', '', [[0, 'keine'], [1, 'leicht'], [2, 'spürbar'], [3, 'stark']])
    + `<div id="where" ${draft.pain ? '' : 'hidden'}><label for="painWhere">Wo tut es weh?</label><input id="painWhere" maxlength="80" value="${esc(draft.painWhere)}" placeholder="z. B. linkes Knie"></div>`
    + scale('free', 'Freie Zeit heute (Minuten)', '', '', [[0, '0'], [30, '30'], [45, '45'], [60, '60'], [90, '90'], [120, '120']])
    + (w.sleepSecs > 0 && w.restingHR > 0 ? '' : `<div><p class="sub" style="margin-bottom:8px">Noch nicht von der Uhr angekommen. Du kannst es eintragen, spätere Uhrwerte haben Vorrang.</p><div class="two">
      ${w.sleepSecs > 0 ? '' : `<div><label for="sleep">Schlaf (h:min)</label><input id="sleep" inputmode="text" placeholder="7:30" value="${draft.sleep ? L.fmtH(draft.sleep).replace(' h ', ':') : ''}"></div>`}${w.restingHR > 0 ? '' : `<div><label for="rhr">Ruhepuls</label><input id="rhr" inputmode="numeric" placeholder="50" value="${draft.rhr ?? ''}"></div>`}</div></div>`)
    + '<p class="warn sub" id="err" role="alert"></p><button class="btn main full" data-act="saveCheckin">Speichern</button>');
}
// Markierter Muskelkater füllt die Frage im Check-in vor.
const soreDefault = () => { const m = Math.max(0, ...Object.values(S.sore[today()] || {})); return m ? { soreness: Math.min(5, m + 1) } : {}; };
function parseSleep(s) { const m = /^(\d{1,2})(?:[:.,](\d{1,2}))?$/.exec(s.trim()); if (!m) return null; const h = +m[1] + (m[2] ? (/:/.test(s) ? +m[2] / 60 : +`0.${m[2]}`) : 0); return h > 0 && h <= 16 ? h : null; }
function saveCheckin() {
  const err = (m) => { $('#err').textContent = m; $('#err').scrollIntoView({ block: 'nearest' }); };
  if (!draft.fatigue || !draft.soreness || !draft.stress || draft.pain == null) return err('Bitte beantworte Müdigkeit, Muskelkater, Stress und Schmerzen.');
  const sl = $('#sleep')?.value.trim(), rh = $('#rhr')?.value.trim(), out = { ...draft };
  if (sl) { if (!(out.sleep = parseSleep(sl))) return err('Schlaf bitte als Stunden:Minuten eingeben, z. B. 7:30.'); } else if ($('#sleep')) delete out.sleep;
  if (rh) { out.rhr = +rh; if (!(out.rhr >= 25 && out.rhr <= 120)) return err('Der Ruhepuls sollte zwischen 25 und 120 liegen.'); } else if ($('#rhr')) delete out.rhr;
  if (out.pain) out.painWhere = $('#painWhere').value.trim(); else delete out.painWhere;
  S.checkins[today()] = out; delete S.choice[today()]; save('checkins', 'choice'); sheet.close(); render(); toast('Gespeichert');
}
function why() {
  const r = L.readiness(today(), S.wellness, S.checkins), tot = r.parts.reduce((a, p) => a + p.weight, 0);
  openSheet('So entsteht die Zahl', `<p class="sub">Jeder Wert bekommt 0 bis 100 Punkte. 50 bedeutet: wie immer bei dir. Dein Gefühl zählt am meisten, denn es bildet Belastung oft besser ab als Messwerte.</p>
  <table><tr><th>Wert</th><th>Punkte</th><th>Anteil</th></tr>${r.parts.map((p) => `<tr><td>${p.label}</td><td>${Math.round(p.score)}</td><td>${Math.round(p.weight / tot * 100)} %</td></tr>`).join('')}</table>
  <p class="sub">Ruhepuls und HRV zählen erst mit, wenn mindestens ${L.MIN_BASE} frühere Tage da sind. Bis dahin wird Schlaf mit 8 Stunden verglichen.</p>`);
}
async function activity(id) {
  const a = S.activities.find((x) => String(x.id) === id); if (!a) return;
  const show = (d) => {
    const s = L.sportOf(a, S.tags), z = a.icu_hr_zone_times, zt = z?.reduce((x, y) => x + y, 0), ld = L.loadOf(a, S.rpe);
    const x = (l, v) => (v ? `<div class="stat"><span>${l}</span><span>${v}</span></div>` : '');
    openSheet(esc(a.name || L.SPORTS[s].name), `<p class="sub">${dateText(a.start_date_local)}, ${a.start_date_local.slice(11, 16)} Uhr</p>${d?.route ? routeView(d.route) + (S.map ? '' : '<button class="btn full" data-act="mapOn" data-id="' + esc(a.id) + '">Auf echter Karte zeigen</button>') : ''}
    <div>${x('Dauer', L.fmtMin(L.minutes(a)))}${x('Strecke', L.distText(a, s))}${x(s === 'bike' ? 'Geschwindigkeit' : 'Tempo', L.paceText(a, s))}${x('Puls Ø / max.', a.average_heartrate && `${Math.round(a.average_heartrate)} / ${Math.round(a.max_heartrate || 0) || '–'}`)}${x('Höhenmeter', a.total_elevation_gain > 0 && `${Math.round(a.total_elevation_gain)} m`)}${x('Belastung', `${Math.round(ld.value)}${ld.estimated ? ' <i>geschätzt</i>' : ''}`)}</div>
    ${s === 'gym' || s === 'hyrox' ? `<button class="btn full" data-act="lift" data-v="${a.start_date_local.slice(0, 10)}">${S.lifts[a.start_date_local.slice(0, 10)]?.length ? 'Übungen ansehen' : 'Übungen eintragen'}</button>` : ''}
    <div role="group" aria-label="Anstrengung"><p style="font-weight:500;margin-bottom:8px">Wie hart war es?</p><div class="seg" style="grid-auto-flow:row;grid-template-columns:repeat(5,1fr)">${Array.from({ length: 10 }, (_, i) => `<button data-act="rpe" data-id="${esc(a.id)}" data-v="${i + 1}" aria-pressed="${S.rpe[a.id] === i + 1}">${i + 1}</button>`).join('')}</div><div class="ends"><span>1 sehr leicht</span><span>10 alles gegeben</span></div></div>
    <h2>Analyse</h2>${L.analyse(a, S.activities, S.tags, S.rpe, d).map((n) => `<div class="note"><b>${n.t}</b><p class="sub">${n.x}</p></div>`).join('')}
    ${zt ? `<div><h2>Zeit je Pulszone</h2>${z.map((v, i) => `<div class="hbar"><span>Zone ${i + 1}</span><i style="width:${v / Math.max(...z) * 100}%"></i><span>${L.mmss(v)}</span></div>`).join('')}</div>` : ''}
    ${s === 'run' && d?.splits?.length ? `<div><h2>Kilometerzeiten</h2><p class="fine">Längerer Balken = schneller</p>${d.splits.map((v, i) => `<div class="hbar"><span>km ${i + 1}</span><i style="width:${Math.min(...d.splits) / v * 100}%"></i><span>${L.mmss(v)}</span></div>`).join('')}</div>` : ''}
    <div><label for="tag">Sportart</label><select id="tag" data-id="${esc(a.id)}">${Object.entries(L.SPORTS).map(([k, v]) => `<option value="${k}" ${k === s ? 'selected' : ''}>${v.name}</option>`).join('')}</select><p class="fine" style="margin-top:6px">Falsch erkannt? Hier ändern, zum Beispiel Gym zu Hyrox.</p></div>`);
    sheet.dataset.view = id;
  };
  show(S.details[a.id]);
  if (!S.details[a.id]) { const d = await loadDetail(a); if (d && sheet.open && sheet.dataset.view === id) { const y = sheet.scrollTop; show(d); sheet.scrollTop = y; } }
}
function editDay(d) {
  const s = plan(L.monday(d)).days[d], x = s && L.sessionText(s, L.monday(d));
  draft = { date: d, sport: s?.sport || 'frei', min: s?.min || 60 };
  openSheet(dateText(d, { weekday: 'long', day: 'numeric', month: 'short' }), `${x ? `<div class="note"><b>${x.title}</b><p class="sub">${x.text}</p></div>` : ''}
    <div><label for="eSport">Sportart</label><select id="eSport"><option value="frei">Frei</option>${Object.entries(L.SPORTS).map(([k, v]) => `<option value="${k}" ${k === s?.sport ? 'selected' : ''}>${v.name}</option>`).join('')}</select></div>
    <div><label for="eMin">Dauer in Minuten</label><input id="eMin" type="number" inputmode="numeric" min="15" max="360" value="${draft.min}"></div>
    ${s ? `<div><label for="eMove">Auf anderen Tag tauschen</label><select id="eMove"><option value="">Nicht tauschen</option>${L.weekDates(L.monday(d)).filter((o) => o !== d && o >= today() && !actsOn(o).length).map((o) => `<option value="${o}">${dateText(o, { weekday: 'long' })}</option>`).join('')}</select></div>` : ''}
    <button class="btn main full" data-act="saveDay">Übernehmen</button>`);
}
function saveDay() {
  const d = draft.date, p = plan(L.monday(d)), sp = $('#eSport').value, min = Math.min(360, Math.max(15, Math.round(+$('#eMin').value) || 60)), to = $('#eMove')?.value;
  if (sp === 'frei') delete p.days[d]; else p.days[d] = { sport: sp, min };
  if (to) { const a = p.days[d], b = p.days[to]; if (b) p.days[d] = b; else delete p.days[d]; if (a) p.days[to] = a; else delete p.days[to]; }
  p.edited = true; save('plans'); sheet.close(); render();
}
function volumeSheet() {
  const mon = L.monday(today()), rows = Array.from({ length: 8 }, (_, i) => L.addDays(mon, -7 * i)).map((m) => {
    const by = {}; for (const a of S.activities) if (L.monday(a.start_date_local) === m) { const s = L.sportOf(a, S.tags); by[s] = (by[s] || 0) + L.minutes(a); }
    return { m, by, total: Object.values(by).reduce((x, y) => x + y, 0) };
  });
  openSheet('Wochenumfang', `<p class="sub">Minuten je Sportart in den letzten 8 Wochen</p><table><tr><th>Woche ab</th><th>Schw.</th><th>Rad</th><th>Lauf</th><th>Gym</th><th>Hyrox</th><th>Summe</th></tr>${rows.map((r) => `<tr><td>${dateText(r.m, { day: 'numeric', month: 'numeric' })}</td>${['swim', 'bike', 'run', 'gym', 'hyrox'].map((s) => `<td>${Math.round(r.by[s] || 0) || '–'}</td>`).join('')}<td>${L.fmtMin(r.total)}</td></tr>`).join('')}</table>${rows.some((r) => r.by.other) ? '<p class="fine">Sonstiges ist nur in der Summe enthalten.</p>' : ''}`);
}
function loadSheet() {
  const s = L.loadSeries(today(), 42, S.wellness, S.activities, S.rpe), n = s.at(-1);
  openSheet('Trainingslast', `<p class="sub"><strong>Fitness</strong> ist deine Belastung der letzten rund 6 Wochen, <strong>Ermüdung</strong> die der letzten Woche. Liegt die Ermüdung lange deutlich höher, brauchst du Erholung.</p>${loadChart(s, 170)}<p class="fine" id="readout" aria-live="polite">Finger über die Linie ziehen für einzelne Tage</p>${loadLegend(n)}
  <details><summary>Als Tabelle</summary><table><tr><th>Tag</th><th>Fitness</th><th>Ermüdung</th><th>Belastung</th></tr>${s.slice(-14).reverse().map((p) => `<tr><td>${dateText(p.date, { weekday: 'short', day: 'numeric', month: 'numeric' })}</td><td>${Math.round(p.ctl)}</td><td>${Math.round(p.atl)}</td><td>${Math.round(p.load)}</td></tr>`).join('')}</table></details>`);
  const svg = sheet.querySelector('[data-load]'), cross = svg.querySelector('[data-cross]');
  const mv = (e) => { const b = svg.getBoundingClientRect(), i = Math.max(0, Math.min(41, Math.round(((e.clientX - b.left) / b.width * 320 - 5) / 310 * 41))), x = 5 + i / 41 * 310, p = s[i];
    cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible'); $('#readout').textContent = `${dateText(p.date, { weekday: 'short', day: 'numeric', month: 'short' })}: Fitness ${Math.round(p.ctl)}, Ermüdung ${Math.round(p.atl)}`; };
  svg.addEventListener('pointermove', mv); svg.addEventListener('pointerdown', mv);
}
const connect = () => openSheet('Verbinden', `<ol class="sub stack" style="padding-left:20px"><li>Auf intervals.icu unter „Settings“ Coros verbinden, Aktivitäten und Wellness einschalten.</li><li>Unten bei „Developer Settings“ einen API-Schlüssel erzeugen und kopieren.</li><li>Hier einfügen.</li></ol>
  <div><label for="key">API-Schlüssel</label><input id="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></div><p class="fine">Der Schlüssel bleibt auf diesem Gerät und wird nur an intervals.icu geschickt.</p>
  <button class="btn main full" data-act="tryKey">Testen und speichern</button><div id="result" aria-live="polite"></div>`);
const results = (rs) => rs.map((r) => `<div class="stat"><span>${r.ok ? '<span class="ok">✓</span>' : r.optional ? '<span class="warn">○</span>' : '<span class="bad">✕</span>'} ${r.t}</span><span>${esc(r.x)}</span></div>`).join('')
  + (rs[0].kind === 'cors' ? '<p class="sub" style="margin-top:10px">Mach bitte einen Screenshot davon und schick ihn mir. Dann bauen wir den Zwischenserver.</p>' : '');
async function test(k, btn) {
  btn.disabled = true; $('#result').innerHTML = '<p class="sub">Teste …</p>';
  const rs = await runTest(k); btn.disabled = false;
  if ($('#result')) $('#result').innerHTML = results(rs);
  return rs[0].ok;
}

// ---------- Foto und Sicherung ----------
async function setPhoto(file) {
  try {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), f = Math.min(1, 1800 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = img.width * f; c.height = img.height * f; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85)); await store.set('photo', blob); showPhoto(blob); render(); toast('Hintergrund geändert');
  } catch { toast('Dieses Bild konnte nicht geöffnet werden.'); }
}
function showPhoto(b) { if (photoUrl) URL.revokeObjectURL(photoUrl); photoUrl = b ? URL.createObjectURL(b) : null; $('#bg').style.backgroundImage = photoUrl ? `url(${photoUrl})` : ''; }
const setDim = () => { const s = $('#shade').style; s.setProperty('--dim', Math.min(1, S.dim / 100)); s.backgroundColor = S.dim > 100 ? `rgba(8,15,30,${(S.dim - 100) / 60})` : ''; };
async function exportData() {
  const f = new File([JSON.stringify({ app: 'training', version: 1, data: S })], `training-${today()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importData(file) {
  try {
    const j = JSON.parse(await file.text()); if (j.app !== 'training' || !j.data) throw 0;
    for (const k of Object.keys(DEFAULTS)) { const v = j.data[k]; if (v != null && typeof v === typeof DEFAULTS[k] && Array.isArray(v) === Array.isArray(DEFAULTS[k])) S[k] = v; }
    if (!j.data.muscles) S.muscles = 0; K.upgrade(S);
    await save(...Object.keys(DEFAULTS)); await store.set('started', true); setDim(); render(); toast('Sicherung geladen');
  } catch { toast('Das ist keine gültige Sicherung.'); }
}

// ---------- Aktionen ----------
const A = {
  sync: () => sync(true), checkin: () => { draft = { free: S.free[L.weekday(today())], ...soreDefault(), ...S.checkins[today()] }; checkin(); }, why, saveCheckin, saveDay, connect, export: exportData,
  volume: volumeSheet, load: loadSheet, activity: (e) => activity(e.dataset.id), editDay: (e) => editDay(e.dataset.id), close: () => sheet.close(),
  draft: (e) => { draft[e.dataset.k] = +e.dataset.v; e.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === e)); if (e.dataset.k === 'pain') $('#where').hidden = !draft.pain; },
  choose: (e) => { S.choice[today()] = e.dataset.v; save('choice'); render(); },
  rpe: (e) => { S.rpe[e.dataset.id] = +e.dataset.v; save('rpe'); render(); const y = sheet.scrollTop; activity(e.dataset.id); sheet.scrollTop = y; },
  tab: (e) => { tab = e.dataset.v; planMon = null; render(); scrollTo(0, 0); $('#main').focus({ preventScroll: true }); },
  week: (e) => { planMon = e.dataset.v; render(); },
  replan: () => { if (S.plans[planMon]?.edited && !confirm('Deine Änderungen an dieser Woche gehen dabei verloren. Neu planen?')) return; delete S.plans[planMon]; render(); toast('Neu geplant'); },
  count: (e) => { S.count = +e.dataset.v; save('count'); dropPlans(); render(); },
  race: () => openSheet('Wettkampf', `<div><label for="rName">Name</label><input id="rName" maxlength="60" value="${esc(S.race.name)}" placeholder="Halbdistanz"></div><div><label for="rDate">Datum</label><input id="rDate" type="date" min="${today()}" value="${S.race.date || ''}"></div><button class="btn main full" data-act="saveRace">Speichern</button>`),
  saveRace: () => { S.race = { name: $('#rName').value.trim(), date: $('#rDate').value || null }; save('race'); sheet.close(); render(); },
  tryKey: async (b) => { const k = $('#key').value.trim(); if (!k) return toast('Bitte zuerst den Schlüssel einfügen.'); if (await test(k, b)) { key = k; await store.set('key', k); await store.set('started', true); started = true; b.dataset.act = 'close'; b.textContent = 'Fertig'; sync(true); } },
  test: () => { openSheet('Verbindungstest', '<div id="result" aria-live="polite"></div><button class="btn full" data-act="retest">Noch einmal testen</button>'); test(key, $('[data-act=retest]')); }, retest: (b) => test(key, b),
  disconnect: async () => { if (!confirm('Verbindung trennen? Bereits geladene Daten bleiben hier.')) return; key = null; await store.set('key', null); render(); },
  noPhoto: async () => { await store.set('photo', null); showPhoto(null); render(); },
  wipe: async () => { if (!confirm('Wirklich alles auf diesem Gerät löschen? Das lässt sich nicht rückgängig machen.')) return; await store.clear(); location.href = location.pathname; },
  skip: async () => { started = true; await store.set('started', true); render(); }, demo: () => { location.search = '?demo'; }, leaveDemo: () => { location.href = location.pathname; },
};
const extras = setupExtras({ S, save, render: () => render(), openSheet, sheet, toast, esc, today, dateText, getKey: () => key, scanLocked: () => scan.locked(), $ });
Object.assign(A, extras.actions, {
  mapOn: (e) => { if (!confirm('Die Kartenbilder kommen von OpenStreetMap. Der Dienst sieht dabei deine Internetadresse und die Gegend deiner Strecke, aber nicht die Strecke selbst. Karte einschalten?')) return; S.map = true; save('map'); render(); activity(e.dataset.id); },
  mapOff: () => { S.map = false; save('map'); render(); },
});
const scan = setupScan({ S, save, render: () => render(), openSheet, sheet, toast, today, dateText, $ });
Object.assign(A, scan.actions, { export: () => { if (!scan.locked()) return exportData(); scan.gate(() => toast('Entsperrt. Tippe noch einmal auf Sichern.'))(); } });
const body = setupBody({ scan, S, save, render: () => render(), openSheet, sheet, toast, esc, today, dateText, $ });
Object.assign(A, body.actions);
// Geänderte Zeiten sollen wirken, aber selbst bearbeitete Wochen bleiben.
function dropPlans() { const m = L.monday(today()); for (const k of Object.keys(S.plans)) if (k >= m && !S.plans[k].edited) delete S.plans[k]; save('plans'); }
let started = false;

document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) A[b.dataset.act]?.(b); else if (e.target === sheet) sheet.close(); });
sheet.addEventListener('close', () => { delete sheet.dataset.view; });
document.addEventListener('input', (e) => { if (e.target.id === 'dim') { S.dim = +e.target.value; setDim(); } });
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'dim') save('dim'); else if (t.id === 'photo' && t.files[0]) setPhoto(t.files[0]); else if (t.id === 'import' && t.files[0]) importData(t.files[0]);
  else if (t.dataset.free) { S.free[+t.dataset.free] = +t.value; save('free'); dropPlans(); }
  else if (t.id === 'tag') { S.tags[t.dataset.id] = t.value; save('tags'); render(); activity(t.dataset.id); }
});
// Morgens bleibt die App oft im Hintergrund offen: beim Zurückkommen neuen Tag und neue Daten holen.
document.addEventListener('visibilitychange', () => { if (!document.hidden && started) { if (!sheet.open) render(); sync(); } });

const ICON = { body: 'M12 7.2a2.4 2.4 0 100-4.8 2.4 2.4 0 000 4.8zM5 10l5-1h4l5 1M10 9v6l-1.5 6.5M14 9v6l1.5 6.5M10 15h4', home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', plan: 'M5 6h14v14H5zM5 10h14M9 3v4M15 3v4', training: 'M3 12h4l3-8 4 16 3-8h4', more: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4' };
function render() {
  $('#nav').hidden = !started; $('#nav').style.display = started ? '' : 'none';
  $('#nav').innerHTML = [['home', 'Heute'], ['plan', 'Plan'], ['training', 'Training'], ['body', 'Körper'], ['more', 'Mehr']].map(([k, n]) => `<button data-act="tab" data-v="${k}" ${tab === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>${n}</button>`).join('');
  $('#main').innerHTML = (demo ? '<div class="demo row"><span>Erfundene Beispieldaten</span><button data-act="leaveDemo">Beenden</button></div>' : '') + (!started ? welcome() : { home, plan: planView, training, body: body.view, more }[tab]());
  body.after();
}

(async () => {
  if (navigator.standalone) document.documentElement.classList.add('standalone');
  demo = new URLSearchParams(location.search).has('demo');
  if (demo) { store.useMemory(); Object.assign(S, (await import('./demo.js')).demo()); K.upgrade(S); started = true; }
  else try {
    for (const k of Object.keys(DEFAULTS)) { const v = await store.get(k); if (v != null) S[k] = v; }
    if (K.upgrade(S)) save('sore', 'muscles');
    await scan.init(); key = await store.get('key'); started = !!(await store.get('started')); const p = await store.get('photo'); if (p) showPhoto(p);
    navigator.storage?.persist?.();
  } catch { toast('Der Speicher ist nicht verfügbar. Nutze bitte kein privates Fenster.'); }
  setDim(); render(); sync();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
