// Wochenrückblick, Coach, Ernährung und Kachel-Anordnung.
import * as L from './logic.js';
import * as R from './review.js';

export const TILES = { ready: 'Bereitschaft', today: 'Heute', volume: 'Wochenumfang', load: 'Trainingslast', last: 'Letztes Training', muscles: 'Muskeln', body: 'Körperwerte', food: 'Ernährung', review: 'Wochenrückblick', race: 'Wettkampf' };
const QUESTIONS = ['Was soll ich heute trainieren und warum?', 'Wie werde ich im Schwimmen besser?', 'Wie steigere ich mein Laufen sicher auf 21 km?', 'Trainiere ich gerade zu viel oder zu wenig?'];

export function setupExtras({ S, save, render, openSheet, sheet, toast, esc, today, dateText, getKey, scanLocked, $ }) {
  const order = () => { const o = (S.tiles.order || []).filter((k) => TILES[k]); return [...o, ...Object.keys(TILES).filter((k) => !o.includes(k))]; };
  const hidden = () => S.tiles.hidden || [];

  function review(mon = R.reviewWeek(today())) {
    const r = R.weekReview(mon, S), x = (a, b) => (b == null ? '' : `<div class="stat"><span>${a}</span><span>${b}</span></div>`), first = S.activities.at(-1)?.start_date_local.slice(0, 10) || today();
    openSheet('Wochenrückblick', `<div class="row"><button class="x" data-act="review" data-v="${L.addDays(mon, -7)}" ${L.monday(first) >= mon ? 'disabled' : ''} aria-label="Woche davor">‹</button><p>${dateText(mon, { day: 'numeric', month: 'short' })} bis ${dateText(L.addDays(mon, 6), { day: 'numeric', month: 'short' })}</p><button class="x" data-act="review" data-v="${L.addDays(mon, 7)}" ${mon >= L.monday(today()) ? 'disabled' : ''} aria-label="Woche danach">›</button></div>
      ${r.n ? `<div>${x('Trainingszeit', L.fmtMin(r.min) + (r.avgMin ? ` <i>Schnitt ${L.fmtMin(r.avgMin)}</i>` : ''))}${x('Belastung', Math.round(r.load) + (r.loadChange != null ? ` <i>${r.loadChange >= 0 ? '+' : '−'}${Math.abs(r.loadChange)} %</i>` : ''))}${x('Schlaf im Schnitt', r.sleep && L.fmtH(r.sleep))}${x('Ruhepuls im Schnitt', r.rhr && Math.round(r.rhr) + (r.rhrBefore ? ` <i>davor ${Math.round(r.rhrBefore)}</i>` : ''))}${x('HRV im Schnitt', r.hrv && `${Math.round(r.hrv)} ms`)}${x('Anstrengung im Schnitt', r.rpe && `${L.fmt1(r.rpe)} von 10`)}${r.planned ? x('Geplant, nicht gemacht', r.planned) : ''}</div>
      <table><tr><th>Sportart</th><th>Einheiten</th><th>Zeit</th><th>Strecke</th></tr>${Object.entries(r.sports).sort((a, b) => b[1].min - a[1].min).map(([s, v]) => `<tr><td>${L.SPORTS[s].name}</td><td>${v.n}</td><td>${L.fmtMin(v.min)}</td><td>${L.distText({ distance: v.dist }, s) || '–'}</td></tr>`).join('')}</table>
      ${r.good.length ? `<div class="note"><b>Gut gelaufen</b><p class="sub">${r.good.join(' ')}</p></div>` : ''}<div class="note"><b>Für die nächste Woche</b><p class="sub">${r.next.join(' ')}</p></div>` : '<p class="sub">In dieser Woche gab es keine Trainings.</p>'}`);
  }

  let use = { training: true, health: true, feel: true, strength: true, food: false, body: false }, asked = '';
  function coach() {
    openSheet('Coach fragen', `<div><label for="q">Deine Frage</label><textarea id="q" rows="3" maxlength="800" placeholder="Zum Beispiel: Wie teile ich diese Woche ein?">${esc(asked)}</textarea></div>
      <div class="chips">${QUESTIONS.map((q) => `<button class="btn" data-act="ask">${q}</button>`).join('')}</div>
      <fieldset><legend class="l">Diese Daten mitgeben</legend>${Object.entries(R.COACH).map(([k, n]) => `<label class="check"><input type="checkbox" data-use="${k}" ${k === 'body' && scanLocked() ? 'disabled' : use[k] ? 'checked' : ''}><span>${n}${k === 'body' && scanLocked() ? ' (gesperrt, erst unter Körper entsperren)' : ''}</span></label>`).join('')}</fieldset>
      <button class="btn main full" data-act="coachCopy">Frage mit Daten kopieren</button>
      <div class="two"><a class="btn" href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Claude öffnen</a><a class="btn" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT öffnen</a></div>
      <p class="fine">So geht es: kopieren, Claude oder ChatGPT öffnen, einfügen, absenden. Was du einfügst, sieht der jeweilige Anbieter. Scan-Bilder, Orte und Strecken sind nie dabei.</p>
      <details><summary>Text vorher ansehen</summary><pre id="pre"></pre></details>`);
    sheet.querySelector('details').ontoggle = () => { $('#pre').textContent = text(); };
  }
  const text = () => { asked = $('#q').value.trim(); return R.coachText(asked || QUESTIONS[0], S, { ...use, body: use.body && !scanLocked() }, today()); };
  async function copy() {
    const t = text(); if (!asked) { $('#q').value = asked = QUESTIONS[0]; }
    try { await navigator.clipboard.writeText(t); toast('Kopiert. Jetzt im Coach einfügen.'); } catch { sheet.querySelector('details').open = true; $('#pre').textContent = t; toast('Bitte den Text unten von Hand kopieren.'); }
  }

  function food() {
    const t = today(), f = R.foodOf(t, S) || {}, i = (id, n, v) => `<div><label for="${id}">${n}</label><input id="${id}" inputmode="decimal" value="${v ? Math.round(v) : ''}"></div>`, w = !scanLocked() && [...S.scans].reverse().find((s) => s.weight)?.weight;
    openSheet('Ernährung heute', `<p class="sub">Trag die Tageswerte aus Yazio ein oder richte einmal die automatische Übernahme ein.</p><div class="two">${i('fK', 'Kalorien (kcal)', f.kcal)}${i('fP', 'Eiweiß (g)', f.protein)}${i('fC', 'Kohlenhydrate (g)', f.carbs)}${i('fF', 'Fett (g)', f.fat)}</div>${w && f.protein ? `<p class="fine">Eiweiß: ${L.fmt1(f.protein / w)} g pro kg Körpergewicht</p>` : ''}
      <button class="btn main full" data-act="foodSave">Speichern</button>
      <details><summary>Automatisch aus Yazio übernehmen</summary><div class="stack"><p class="sub">Yazio schreibt in Apple Health. Eine Web-App darf Health nicht lesen, ein iPhone-Kurzbefehl schon. Er schickt die Werte an intervals.icu, und die App holt sie dort ab. Deine Ernährungswerte liegen dann auch bei intervals.icu.</p>
      <ol class="sub stack" style="padding-left:20px"><li><b>Prüfen:</b> In Yazio unter Einstellungen Apple Health verbinden. In der Health-App muss danach unter Ernährung „Protein“ einen Wert zeigen. Wenn nicht, gib die Werte oben von Hand ein.</li>
      <li><b>Kurzbefehle-App:</b> Neuen Kurzbefehl anlegen. Aktion „Health-Messungen suchen“ mit Typ „Nahrungsenergie“ und Startdatum „ist heute“, danach „Statistiken berechnen“ mit „Summe“ und „Zahl runden“.</li><li>Das Gleiche für Protein, Kohlenhydrate und Fett (gesamt).</li>
      <li>Aktion „Datum formatieren“: aktuelles Datum, eigenes Format <b>yyyy-MM-dd</b>.</li><li>Aktion „Inhalte von URL abrufen“. Adresse einfügen und direkt dahinter das formatierte Datum setzen.<br><button class="btn" data-act="copyUrl" style="margin-top:8px">Adresse kopieren</button></li>
      <li>Dort Methode <b>PUT</b>. Bei „Header“ den Namen <b>Authorization</b> anlegen und als Wert einfügen:<br><button class="btn" data-act="copyAuth" style="margin-top:8px" ${getKey() ? '' : 'disabled'}>Zugangswert kopieren</button><br>Er ist wie ein Passwort. Gib den Kurzbefehl deshalb nicht weiter.</li>
      <li>Anfragetext „JSON“ mit vier Feldern vom Typ Zahl: <b>kcalConsumed</b>, <b>protein</b>, <b>carbohydrates</b>, <b>fatTotal</b>, jeweils mit dem passenden Ergebnis.</li><li>Unter „Automation“ täglich zum Beispiel um 22 Uhr sofort ausführen lassen. Das iPhone muss dabei entsperrt sein, weil Health sonst gesperrt ist.</li></ol><p class="fine">Die Namen können je nach iOS-Version leicht abweichen.</p></div></details>`);
  }
  function foodSave() {
    const n = (id) => { const v = parseFloat($(id).value.replace(',', '.')); return v > 0 && v < 20000 ? Math.round(v) : null; }, f = { kcal: n('#fK'), protein: n('#fP'), carbs: n('#fC'), fat: n('#fF') };
    if (Object.values(f).some(Boolean)) S.food[today()] = f; else delete S.food[today()];
    save('food'); sheet.close(); render();
  }

  function arrange() {
    const o = order(), h = hidden(), y = sheet.open ? sheet.scrollTop : 0;
    openSheet('Kacheln anordnen', `<p class="sub">Mit den Pfeilen verschieben, mit dem Haken ein- und ausblenden.</p><div>${o.map((k, i) => `<div class="stat" style="align-items:center"><label class="check" style="flex:1;margin:0"><input type="checkbox" data-tile="${k}" ${h.includes(k) ? '' : 'checked'}><span>${TILES[k]}</span></label><button class="x" data-act="tileMove" data-v="${k}" data-d="-1" ${i ? '' : 'disabled'} aria-label="${TILES[k]} nach oben">↑</button><button class="x" data-act="tileMove" data-v="${k}" data-d="1" ${i < o.length - 1 ? '' : 'disabled'} aria-label="${TILES[k]} nach unten">↓</button></div>`).join('')}</div><button class="btn main full" data-act="close">Fertig</button>`);
    sheet.scrollTop = y;
  }
  document.addEventListener('change', (e) => { const d = e.target.dataset; if (d?.use) use[d.use] = e.target.checked; if (d?.tile) { S.tiles = { order: order(), hidden: e.target.checked ? hidden().filter((k) => k !== d.tile) : [...hidden(), d.tile] }; save('tiles'); render(); } });
  const clip = async (t) => { try { await navigator.clipboard.writeText(t); toast('Kopiert'); } catch { toast('Kopieren wurde nicht erlaubt.'); } };

  // Karte: Das Laden der Bilder verrät OpenStreetMap die Gegend, deshalb nur nach Zustimmung.
  function mapHtml(pts) {
    const v = R.mapView(pts);
    return `<div class="map" role="img" aria-label="Strecke auf der Karte">${v.tiles.map((t) => `<img alt="" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" src="https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png" style="left:${t.l}%;top:${t.t}%;width:${v.tw}%;height:${v.th}%">`).join('')}<svg viewBox="0 0 320 180" aria-hidden="true"><path d="M${v.path.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}" fill="none" stroke="#0b1424" stroke-width="6" stroke-linejoin="round" stroke-linecap="round" opacity=".6"/><path d="M${v.path.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${v.path[0][0]}" cy="${v.path[0][1]}" r="5" fill="#7c93ff" stroke="#fff" stroke-width="2"/></svg><small>© OpenStreetMap-Mitwirkende</small></div>`;
  }

  return { order, hidden, mapHtml, actions: {
    review: (e) => review(e.dataset.v), coach, ask: (e) => { $('#q').value = asked = e.textContent; }, coachCopy: copy, food, foodSave, arrange,
    tileMove: (e) => { const o = order(), i = o.indexOf(e.dataset.v), j = i + +e.dataset.d; [o[i], o[j]] = [o[j], o[i]]; S.tiles = { order: o, hidden: hidden() }; save('tiles'); render(); arrange(); },
    copyUrl: () => clip('https://intervals.icu/api/v1/athlete/0/wellness/'), copyAuth: () => clip('Basic ' + btoa('API_KEY:' + getKey())),
  } };
}
