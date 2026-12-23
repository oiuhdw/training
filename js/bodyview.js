// Bereich „Körper“: Figur, Muskelkater, Muskelkarte und Krafttagebuch.
import * as L from './logic.js';
import * as K from './strength.js';
import { mountBody } from './body3d.js';

export const SORE = ['', '#ecc795', '#f2a660', '#ef8142', '#e25a34', '#c93328'];
export const LOAD = ['#5f6a86', '#5870c4', '#7c96ff', '#c3d0ff'];
const SORE_TEXT = ['kein Muskelkater', 'kaum spürbar', 'leicht', 'deutlich', 'stark', 'sehr stark'];

export function setupBody({ scan, S, save, render, openSheet, sheet, toast, esc, today, dateText, $ }) {
  let mode = 'sore', fig = null, host = null, side = 0, days = 7, editing = null, sel = '', whole = false, shaped = '';
  const sore = () => S.sore[today()] || {};
  const load = (d = 7) => { const r = K.muscleLoad(today(), d, S); for (const m in r.load) r.load[m] *= 7 / d; return r; };
  const muscleButtons = () => `<details><summary>Muskel aus einer Liste wählen</summary>${Object.values(K.GROUPS).map(([g, ms]) => `<p class="fine" style="margin:10px 0 6px">${g}</p><div class="chips">${Object.entries(ms).map(([k, n]) => `<button class="btn" data-act="muscle" data-v="${k}">${n}</button>`).join('')}</div>`).join('')}</details>`;
  // Körperform: eigene Wahl, sonst Angabe beim Scan; Maße nur, wenn die Scans nicht gesperrt sind.
  function shape() {
    const sex = S.profile.figure ?? (S.profile.sex || ''), c = scan.locked() ? null : S.scans.at(-1);
    return c ? { sex, height: c.height, waist: c.tape?.waist || c.m.waist, hip: c.m.hip, shoulder: c.m.shoulder, thigh: c.m.thigh } : { sex };
  }
  const figureForm = () => { const s = shape(); return `<details><summary>Figur anpassen</summary><div class="stack"><div class="seg">${[['m', 'Männlich'], ['f', 'Weiblich'], ['', 'Neutral']].map(([v, n]) => `<button data-act="figForm" data-v="${v}" aria-pressed="${s.sex === v}">${n}</button>`).join('')}</div><p class="fine">${s.height ? 'Taille, Hüfte, Schultern und Oberschenkel folgen grob deinem letzten Scan. Die Muskeln sind immer gleich stark gezeichnet, sie zeigen nicht deinen echten Muskelaufbau.' : scan.locked() ? 'Deine Scans sind gesperrt, deshalb siehst du die Standardfigur. Nach dem Entsperren passt sie sich deinen Maßen an.' : 'Nach deinem ersten Körper-Scan passt sich die Figur grob deinen Maßen an.'}</p></div></details>`; };
  const ago = (d) => { const n = L.daysBetween(d, today()); return n === 0 ? 'heute' : n === 1 ? 'gestern' : `vor ${n} Tagen`; };
  const tag = () => (sel ? `<b>${K.MNAME[sel]}</b><br>${sore()[sel] ? `Muskelkater ${sore()[sel]}/5` : 'kein Muskelkater'}` : '');
  function info() {
    if (!sel) return '<p class="sub">Tippe auf einen Muskel, um ihn auszuwählen.</p>';
    const v = sore()[sel] || 0, l = load(7).load[sel], t = K.lastTrained(sel, today(), S), sib = K.siblings(sel).length > 1;
    return `<div class="row"><h2>${K.MNAME[sel]}</h2><button class="x" data-act="muscleOff" aria-label="Auswahl aufheben">×</button></div>
      <p class="sub">${t ? `Zuletzt trainiert: ${ago(t.date)} (${esc(t.by)})` : 'Noch kein Training eingetragen'}<br>${L.fmt1(l)} Sätze in 7 Tagen, ${K.LEVELS[K.loadLevel(l)]}</p>
      <div role="group" aria-label="Muskelkater"><p style="font-weight:500;margin:10px 0 8px">Muskelkater heute</p><div class="seg">${[0, 1, 2, 3, 4, 5].map((n) => `<button data-act="setSore" data-m="${sel}" data-v="${n}" aria-pressed="${v === n}">${n}</button>`).join('')}</div><div class="ends"><span>keiner</span><span>sehr stark</span></div></div>
      ${sib ? `<label class="check"><input type="checkbox" data-whole ${whole ? 'checked' : ''}><span>Für alle Teile übernehmen (${K.siblingName(sel)})</span></label>` : ''}
      <p class="fine">Übungen: ${Object.values(K.EXERCISES).filter((e) => e.a.includes(sel)).slice(0, 3).map((e) => e.n).join(', ')}</p>`;
  }
  function view() {
    const t = today(), s = sore(), marked = Object.entries(s).sort((a, b) => b[1] - a[1]), yest = S.sore[L.addDays(t, -1)];
    const r = load(days), weak = K.weakSpots(r.load, s);
    return `<div class="narrow"><p class="sub">Dein Körper</p><h1>${mode === 'sore' ? 'Wo spürst du <span>Muskelkater?</span>' : 'Was hast du <span>trainiert?</span>'}</h1>
    <div class="seg"><button data-act="bodyMode" data-v="sore" aria-pressed="${mode === 'sore'}">Muskelkater</button><button data-act="bodyMode" data-v="load" aria-pressed="${mode === 'load'}">Muskelkarte</button></div>
    <section class="tile" style="margin-top:12px"><div class="figwrap"><div id="figure"></div><p id="mname" ${sel ? '' : 'hidden'}>${tag()}</p><div class="figzoom"><button class="x" data-act="figZoom" data-v="1.6" aria-label="Vergrößern">+</button><button class="x" data-act="figZoom" data-v="0.625" aria-label="Verkleinern">−</button></div></div>
      <div class="row" style="margin-top:6px"><p class="fine">Ziehen: drehen. Zwei Finger oder Doppeltipp: zoomen.</p><button class="btn" data-act="flip">Umdrehen</button></div>
      <div id="minfo" aria-live="polite">${info()}</div>
      <div class="ramp" aria-hidden="true">${(mode === 'sore' ? SORE.slice(1) : LOAD).map((c, i) => `<span><i style="background:${c}"></i>${mode === 'sore' ? i + 1 : K.LEVELS[i]}</span>`).join('')}</div>${muscleButtons()}${figureForm()}</section>
    ${mode === 'sore' ? `<section class="tile stack" style="margin-top:12px">${`<h2>Heute markiert</h2>`}${marked.length ? marked.map(([m, v]) => `<button class="stat" style="width:100%" data-act="muscle" data-v="${m}"><span>${K.MNAME[m]}</span><span>${v}/5 <i>${SORE_TEXT[v]}</i></span></button>`).join('') : '<p class="sub">Noch nichts. Tippe auf die Stelle an der Figur.</p>'}
      ${!marked.length && yest && Object.keys(yest).length ? '<button class="btn full" data-act="soreYesterday">Von gestern übernehmen</button>' : ''}</section>`
    : `<section class="tile stack" style="margin-top:12px"><div class="row"><h2>Zeitraum</h2><span class="pill">Sätze pro Woche</span></div><div class="seg">${[[7, '7 Tage'], [28, '4 Wochen']].map(([d, n]) => `<button data-act="bodyDays" data-v="${d}" aria-pressed="${days === d}">${n}</button>`).join('')}</div>
      ${r.missing ? `<p class="sub warn">${r.missing === 1 ? 'Ein Gym-Training ist' : `${r.missing} Gym-Trainings sind`} nicht eingetragen und ${r.missing === 1 ? 'fehlt' : 'fehlen'} auf der Karte.</p>` : ''}
      <h2>Das könnte mehr vertragen</h2>${weak.length ? weak.map((w) => `<div class="note"><b>${K.MNAME[w.m]}</b><p class="sub">Zum Beispiel ${w.ex.join(' oder ')}</p></div>`).join('') : '<p class="sub">Alle großen Muskeln haben genug abbekommen.</p>'}
      <p class="fine">Die Karte zeigt, was du trainiert hast, nicht wie groß ein Muskel ist. Laufen, Rad und Schwimmen sind grob geschätzt.</p></section>`}
    ${scan.section()}
    <section class="tile stack" style="margin-top:12px"><h2>Krafttagebuch</h2>${recent()}<button class="btn main full" data-act="lift" data-v="${t}">Heutiges Krafttraining eintragen</button><button class="btn full" data-act="liftProgress">Fortschritt ansehen</button></section></div>`;
  }
  const recent = () => Object.keys(S.lifts).filter((d) => S.lifts[d].length).sort().reverse().slice(0, 4).map((d) => `<button class="stat" style="width:100%" data-act="lift" data-v="${d}"><span>${dateText(d, { weekday: 'short', day: 'numeric', month: 'short' })}</span><span>${S.lifts[d].length} Übungen, ${S.lifts[d].reduce((a, x) => a + x.sets.filter(K.validSet).length, 0)} Sätze</span></button>`).join('');

  let shown = '';
  function paint() {
    if (!fig) return;
    const c = {};
    if (mode === 'sore') for (const [m, v] of Object.entries(sore())) c[m] = SORE[v];
    else { const { load: l } = load(days); for (const m in l) c[m] = LOAD[K.loadLevel(l[m])]; }
    const sh = shape(), k = JSON.stringify(sh); if (k !== shaped) { shaped = k; fig.setShape(sh); }
    fig.paint(c); if (sel !== shown) { shown = sel; fig.select(sel); }
  }
  // Die Figur bleibt beim Neuzeichnen der Seite erhalten, damit Drehung und Grafikspeicher nicht verloren gehen.
  async function after() {
    const slot = $('#figure'); if (!slot) { host = null; fig = null; return; }
    if (host && fig) { slot.replaceWith(host); return paint(); }
    host = slot;
    const h = slot; h.innerHTML = '<p class="sub" style="text-align:center;padding-top:200px">Figur wird geladen …</p>';
    try { const f = await (shaped = JSON.stringify(shape()), shown = '', mountBody(h, { onPick: pick, shape: shape() })); h.querySelector('p')?.remove(); if (h !== host) return f?.dispose(); fig = f; fig?.turn(side); paint(); }
    catch { h.innerHTML = '<p class="sub" style="padding:40px 0">Die 3D-Figur konnte nicht geladen werden. Du kannst die Muskeln unten aus der Liste wählen.</p>'; h.style.height = 'auto'; host = null; }
  }

  // Nur die Karte und das Leuchten ändern; die Seite bleibt stehen, wo sie ist.
  function pick(m) { sel = m === sel ? '' : m; const i = $('#minfo'); if (i) { i.innerHTML = info(); $('#mname').innerHTML = tag(); $('#mname').hidden = !sel; } paint(); }
  function fromList(m) { sel = ''; pick(m); if (['reardelt', 'triceps', 'traps', 'midback', 'lats', 'lowerback', 'glutes', 'hamouter', 'haminner', 'calves', 'soleus'].includes(m) !== Math.cos(fig?.yaw ?? side) < 0) { side = side ? 0 : Math.PI; fig?.turn(side); } $('.figwrap')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  document.addEventListener('change', (e) => { if ('whole' in (e.target.dataset || {})) { whole = e.target.checked; const v = sore()[sel]; if (whole && v) setSore(sel, v); } });
  function setSore(m, v) { const t = today(), s = S.sore[t] ||= {}; for (const p of whole ? K.siblings(m) : [m]) if (v) s[p] = v; else delete s[p]; save('sore'); const y = scrollY; render(); scrollTo(0, y); }

  // ---------- Krafttagebuch ----------
  function lift(d) {
    editing = d; const items = S.lifts[d] ||= [], y = sheet.open ? sheet.scrollTop : 0;
    const groups = [['Gym', Object.entries(K.EXERCISES).filter(([k]) => !HY.has(k))], ['Hyrox', Object.entries(K.EXERCISES).filter(([k]) => HY.has(k))], ['Eigene', Object.entries(S.own)]];
    openSheet('Krafttraining', `<p class="sub">${dateText(d)}. Wird automatisch gespeichert.</p>
      ${items.map((it, i) => { const e = K.exercise(it.ex, S.own), last = K.lastTime(S.lifts, it.ex, d);
        return `<section class="lift"><div class="row"><h2 style="font-size:16px">${esc(e.n)}</h2><button class="x" data-act="liftDel" data-i="${i}" aria-label="${esc(e.n)} entfernen">×</button></div>
        ${last ? `<p class="fine">Letztes Mal: ${last.sets.map((s) => K.setText(s, e.u)).join(', ')}</p>` : ''}
        <div class="sets"><span class="fine">Satz</span><span class="fine">kg</span><span class="fine">${K.UNIT[e.u]}</span><span></span>${it.sets.map((s, j) => `<span class="sub">${j + 1}</span><input data-set="${i},${j},kg" inputmode="decimal" aria-label="Gewicht Satz ${j + 1}" value="${s.kg ? String(s.kg).replace('.', ',') : ''}" placeholder="–"><input data-set="${i},${j},n" inputmode="numeric" aria-label="${K.UNIT[e.u]} Satz ${j + 1}" value="${s.n || ''}" placeholder="0"><button class="x" data-act="setDel" data-i="${i}" data-j="${j}" aria-label="Satz ${j + 1} löschen">−</button>`).join('')}</div>
        <button class="btn full" data-act="setAdd" data-i="${i}">Satz hinzufügen</button></section>`; }).join('')}
      <div><label for="addEx">Übung hinzufügen</label><select id="addEx"><option value="">Auswählen …</option>${groups.filter(([, x]) => x.length).map(([g, x]) => `<optgroup label="${g}">${x.sort((a, b) => a[1].n.localeCompare(b[1].n, 'de')).map(([k, e]) => `<option value="${k}">${esc(e.n)}</option>`).join('')}</optgroup>`).join('')}<option value="_own">Eigene Übung anlegen …</option></select></div>
      <div id="ownForm" hidden class="stack"><div><label for="ownName">Name</label><input id="ownName" maxlength="40"></div><div class="two"><div><label for="ownM">Hauptmuskel</label><select id="ownM">${Object.entries(K.MNAME).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div><div><label for="ownU">Zählt in</label><select id="ownU"><option value="wdh">Wiederholungen</option><option value="m">Metern</option><option value="s">Sekunden</option></select></div></div><button class="btn full" data-act="ownSave">Übung anlegen</button></div>
      <button class="btn main full" data-act="liftDone">Fertig</button>`);
    sheet.scrollTop = y;
  }
  const add = (ex) => { const last = K.lastTime(S.lifts, ex, editing); S.lifts[editing].push({ ex, sets: [{ kg: last?.sets[0].kg || 0, n: 0 }] }); save('lifts'); lift(editing); };
  function progressSheet() {
    const ids = [...new Set(Object.values(S.lifts).flat().map((x) => x.ex))].map((id) => [id, K.progress(S.lifts, id)]).filter(([, p]) => p.length);
    openSheet('Fortschritt', ids.length ? `<p class="sub">Bestwert ist dein geschätztes Maximum für eine Wiederholung. Es wird nur aus Sätzen mit höchstens 12 Wiederholungen berechnet.</p>${ids.map(([id, p]) => { const e = K.exercise(id, S.own), b = p.filter((x) => x.best), a = b[0]?.best, z = b.at(-1)?.best;
      return `<details><summary><span style="flex:1;color:var(--ink)">${esc(e.n)}</span><span>${z ? `${Math.round(z)} kg${b.length > 1 ? ` (${z >= a ? '+' : '−'}${Math.abs(Math.round(z - a))})` : ''}` : `${p.length}×`}</span></summary><table>${p.slice(-10).reverse().map((x) => `<tr><td>${dateText(x.date, { day: 'numeric', month: 'short' })}</td><td>${x.sets.map((s) => K.setText(s, e.u)).join(', ')}</td></tr>`).join('')}</table></details>`; }).join('')}` : '<p class="sub">Hier siehst du deine Entwicklung, sobald du Krafttrainings eingetragen hast.</p>');
  }

  document.addEventListener('input', (e) => {
    const k = e.target.dataset?.set; if (!k) return;
    const [i, j, f] = k.split(','), v = parseFloat(e.target.value.replace(',', '.'));
    S.lifts[editing][i].sets[j][f] = v > 0 && v < 100000 ? (f === 'n' ? Math.round(v) : v) : 0; save('lifts');
  });
  document.addEventListener('change', (e) => { if (e.target.id !== 'addEx') return; if (e.target.value === '_own') { $('#ownForm').hidden = false; $('#ownName').focus(); } else if (e.target.value) add(e.target.value); });
  sheet.addEventListener('close', () => {
    if (!editing) return; // leere Übungen und Sätze beim Schließen aufräumen
    const xs = S.lifts[editing].map((x) => ({ ...x, sets: x.sets.filter(K.validSet) })).filter((x) => x.sets.length);
    if (xs.length) S.lifts[editing] = xs; else delete S.lifts[editing];
    editing = null; save('lifts'); render();
  });

  return {
    view, after, load, sore,
    actions: {
      bodyMode: (e) => { mode = e.dataset.v; render(); }, bodyDays: (e) => { days = +e.dataset.v; render(); },
      flip: () => { side = Math.cos(fig?.yaw ?? side) > 0 ? Math.PI : 0; fig?.reset(); fig?.turn(side); }, muscle: (e) => fromList(e.dataset.v), muscleOff: () => pick(''),
      figZoom: (e) => fig?.zoomBy(+e.dataset.v), figForm: (e) => { S.profile = { ...S.profile, figure: e.dataset.v }; save('profile'); const y = scrollY; render(); scrollTo(0, y); },
      setSore: (e) => setSore(e.dataset.m, +e.dataset.v),
      soreYesterday: () => { S.sore[today()] = { ...S.sore[L.addDays(today(), -1)] }; save('sore'); render(); },
      lift: (e) => lift(e.dataset.v), liftDone: () => { sheet.close(); toast('Gespeichert'); }, liftProgress: progressSheet,
      liftDel: (e) => { const it = S.lifts[editing][e.dataset.i]; if (it.sets.some(K.validSet) && !confirm('Diese Übung mit allen Sätzen entfernen?')) return; S.lifts[editing].splice(e.dataset.i, 1); save('lifts'); lift(editing); },
      setAdd: (e) => { const x = S.lifts[editing][e.dataset.i].sets; x.push({ ...(x.at(-1) || { kg: 0, n: 0 }) }); save('lifts'); lift(editing); },
      setDel: (e) => { S.lifts[editing][e.dataset.i].sets.splice(e.dataset.j, 1); save('lifts'); lift(editing); },
      ownSave: () => { const n = $('#ownName').value.trim(); if (!n) return toast('Bitte gib der Übung einen Namen.'); const id = 'own' + Date.now(); S.own[id] = { n, u: $('#ownU').value, a: [$('#ownM').value], b: [] }; save('own'); add(id); },
    },
  };
}
const HY = new Set(['sledpush', 'sledpull', 'skierg', 'rower', 'burpee', 'carry', 'sandbag', 'wallball']);
