// Körper-Scan: Aufnahme und Auswertung laufen vollständig auf diesem Gerät.
import * as store from './store.js';
import * as K from './lock.js';
import * as M from './scanmath.js';
import * as L from './logic.js';

let pose;
const loadPose = () => pose ??= import('../vendor/mediapipe/vision_bundle.mjs').then(async ({ FilesetResolver, PoseLandmarker }) => {
  const files = await FilesetResolver.forVisionTasks(new URL('vendor/mediapipe', document.baseURI).href);
  return PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: 'vendor/mediapipe/pose_landmarker_lite.task', delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true });
}).catch((e) => { pose = null; throw e; });
const detect = (pl, src) => { const r = pl.detect(src), m = r.segmentationMasks?.[0], out = { lm: r.landmarks[0] || null, mask: m ? m.getAsFloat32Array().slice() : null, W: m?.width, H: m?.height }; r.segmentationMasks?.forEach((x) => x.close()); return out; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NAMES = { waist: 'Taille (Umfang)', hip: 'Hüfte (Umfang)', shoulder: 'Schulterbreite', thigh: 'Oberschenkel (Breite)' };
const VIEWS = 24, TURN = 16000, EVERY = 250;

export function setupScan({ S, save, render, openSheet, sheet, toast, today, dateText, $ }) {
  let cam = null, urls = [], lock = null, key = null, next = null, busy = false;
  const locked = () => !!lock && !key;
  const cm = (x) => `${L.fmt1(x)} cm`, range = ([a, b]) => `${Math.round(a)}–${Math.round(b)} kg`;
  const latestWeight = () => { const d = Object.keys(S.wellness).filter((k) => S.wellness[k].weight > 0).sort().pop(); return S.scans.at(-1)?.weight || (d && Math.round(S.wellness[d].weight * 10) / 10) || ''; };
  const values = (s) => { const bf = M.bodyFat({ sex: s.sex, height: s.height, waist: s.m.waist, tape: s.tape }); return { bf, ms: M.masses(s.weight, bf) }; };

  // ---------- Sperre ----------
  const init = async () => { lock = (await store.get('scanlock')) || null; };
  const gate = (fn) => (...a) => { if (!locked()) return fn(...a); next = () => fn(...a); ask(); };
  const field = (id, name) => `<div><label for="${id}">${name}</label><input id="${id}" type="password" inputmode="numeric" autocomplete="off" maxlength="32"></div>`;
  const form = (title, html, act, label) => { openSheet(title, `${html}<p class="warn sub" id="err" role="alert"></p><button class="btn main full" data-act="${act}">${label}</button>`); sheet.dataset.scan = '1'; sheet.querySelectorAll('input').forEach((i) => { i.onkeydown = (e) => { if (e.key === 'Enter') sheet.querySelector(`[data-act=${act}]`).click(); }; }); sheet.querySelector('input').focus(); };
  const fail = (m) => { const e = $('#err'); if (e) e.textContent = m; };
  const once = (fn) => async (...a) => { if (busy) return; busy = true; try { await fn(...a); } catch { fail('Das hat nicht geklappt. Versuch es noch einmal.'); } finally { busy = false; } };
  function ask() { form('Scans gesperrt', field('code', 'Dein Code'), 'lockOpen', 'Entsperren'); sheet.insertAdjacentHTML('beforeend', '<button class="btn full" data-act="lockForgot">Code vergessen</button>'); }
  // Prüft den Code samt Wartezeit; Fehlversuche überstehen einen Neustart.
  async function check(code, fn) {
    const wait = lock.until - Date.now(); if (wait > 0) return fail(`Zu viele Versuche. Warte noch ${Math.ceil(wait / 1000)} Sekunden.`), null;
    fail('Wird geprüft …'); const r = await fn(code);
    if (!r) { lock.fails++; lock.until = Date.now() + K.pause(lock.fails); await store.set('scanlock', lock); fail(K.pause(lock.fails) ? `Falscher Code. Warte ${K.pause(lock.fails) / 1000} Sekunden.` : 'Falscher Code.'); return null; }
    if (lock.fails) { lock.fails = lock.until = 0; await store.set('scanlock', lock); } return r;
  }
  async function convert(k, on) { for (const s of S.scans) { const v = await store.get('scan:' + s.id); if (v?.length && K.sealed(v) !== on) await store.set('scan:' + s.id, await (on ? K.seal(v, k) : K.unseal(v, k))); } }
  const unlock = once(async () => {
    const k = await check($('#code').value, (c) => K.open(lock, c)); if (!k || document.hidden || !sheet.open || !$('#code')) return;
    key = k; await convert(k, true); const go = next; next = null; sheet.close(); render(); go?.();
  });
  const setup = () => form('Scans mit Code schützen', `<p class="sub">Die Bilder werden mit deinem Code verschlüsselt. Nimm nicht den Code deines iPhones.</p>${field('c1', 'Neuer Code (mindestens 6 Ziffern)')}${field('c2', 'Code wiederholen')}<p class="note sub">Merk dir den Code gut. Ohne ihn sind die Bilder verloren, niemand kann sie wiederherstellen.</p>`, 'lockSave', 'Sperre einschalten');
  const fresh = () => { const a = $('#c1').value; if (!K.validCode(a)) return fail('Bitte mindestens 6 Ziffern eingeben.'), null; if (/^(\d)\1+$/.test(a) || '01234567890'.includes(a) || '09876543210'.includes(a)) return fail('Dieser Code ist zu leicht zu erraten.'), null; if (a !== $('#c2').value) return fail('Die beiden Codes sind verschieden.'), null; return a; };
  const saveLock = once(async () => {
    const c = fresh(); if (!c || lock) return; fail('Bilder werden verschlüsselt …');
    const n = await K.create(c); await store.set('scanlock', n.lock); lock = n.lock; key = n.key; await convert(key, true);
    free(); sheet.close(); render(); toast('Sperre ist an');
  });
  const change = () => form('Code ändern', field('c0', 'Bisheriger Code') + field('c1', 'Neuer Code (mindestens 6 Ziffern)') + field('c2', 'Neuen Code wiederholen'), 'lockRecode', 'Code ändern');
  const recode = once(async () => { const c = fresh(); if (!c) return; const n = await check($('#c0').value, (o) => K.recode(lock, o, c)); if (!n) return; await store.set('scanlock', n); lock = n; sheet.close(); toast('Code geändert'); });
  const remove = () => { form('Sperre ausschalten', `<p class="sub">Die Bilder liegen danach wieder unverschlüsselt auf diesem Gerät.</p>${field('code', 'Dein Code')}`, 'lockRemove', 'Sperre ausschalten'); };
  const removeNow = once(async () => { const k = await check($('#code').value, (c) => K.open(lock, c)); if (!k) return; await convert(k, false); await store.del('scanlock'); lock = key = null; sheet.close(); render(); toast('Sperre ist aus'); });
  const forgot = once(async () => { if (!confirm('Ohne Code lassen sich die Bilder nicht öffnen. Alle Scans mit Bildern und Maßen löschen und neu anfangen?')) return; for (const s of S.scans) await store.del('scan:' + s.id); S.scans = []; await save('scans'); await store.del('scanlock'); lock = key = next = null; sheet.close(); render(); toast('Alle Scans gelöscht'); });
  function lockNow() { if (!lock || !key) return; key = next = null; closeCamera(); if (sheet.open) sheet.close(); free(); render(); }

  function section() {
    if (locked()) return `<section class="tile stack" style="margin-top:12px"><div class="row"><h2>Körper-Scan</h2><span class="pill">Gesperrt</span></div><p class="sub">Bilder und Maße sind mit deinem Code geschützt.</p><button class="btn main full" data-act="lockAsk">Entsperren</button></section>`;
    const s = S.scans.at(-1);
    return `<section class="tile stack" style="margin-top:12px"><div class="row"><h2>Körper-Scan</h2>${s ? `<span class="pill">${dateText(s.date, { day: 'numeric', month: 'short' })}</span>` : ''}</div>
      ${s ? `<div>${facts(s)}</div>${trend()}` : '<p class="sub">Stell dein Handy auf und dreh dich einmal langsam. Die App hält dich von allen Seiten fest und misst deine Umrisse, damit du Veränderungen siehst.</p>'}
      <button class="btn ${s ? '' : 'main'} full" data-act="scanStart">Neuer Scan</button>${s ? '<button class="btn full" data-act="scanView">Ansehen und vergleichen</button>' : ''}
      ${lock ? '<button class="btn full" data-act="lockNow">Jetzt sperren</button><div class="two"><button class="btn" data-act="lockChange">Code ändern</button><button class="btn" data-act="lockOff">Sperre ausschalten</button></div>' : '<button class="btn full" data-act="lockSetup">Mit Code schützen</button>'}
      <p class="fine">Aufnahme und Auswertung bleiben auf diesem Gerät.${lock ? ' Sobald du die App verlässt, sperrt sie die Scans wieder.' : ''}</p></section>`;
  }
  const facts = (s) => { const { bf, ms } = values(s), x = (a, b) => `<div class="stat"><span>${a}</span><span>${b}</span></div>`;
    return Object.keys(NAMES).filter((k) => s.m[k]).map((k) => x(NAMES[k], `≈ ${cm(s.m[k])}`)).join('')
      + (s.weight ? x('Gewicht', `${String(s.weight).replace('.', ',')} kg`) : '')
      + (bf ? x('Körperfett, grob', `${Math.max(2, Math.round(bf.v - bf.pm))}–${Math.round(bf.v + bf.pm)} % <i>${bf.by}</i>`) : '')
      + (ms ? x('Muskelmasse, sehr grob', range(ms.muscle)) : ''); };
  function trend() {
    if (S.scans.length < 2) return '';
    const a = S.scans[0], b = S.scans.at(-1), t = diff(a, b).filter((d) => d.sure);
    return `<p class="sub">Seit ${dateText(a.date, { day: 'numeric', month: 'short' })}: ${t.length ? t.map((d) => `${NAMES[d.k].split(' (')[0]} ${d.d > 0 ? '+' : '−'}${cm(Math.abs(d.d))}`).join(', ') : 'keine sichere Veränderung der Maße'}.</p>`;
  }
  const diff = (a, b) => Object.keys(NAMES).map((k) => ({ k, ...M.change(k, a.m[k], b.m[k]) })).filter((x) => x.d != null);

  function start() {
    const p = S.profile, last = S.scans.at(-1)?.tape || {};
    openSheet('Neuer Scan', `<div class="two"><div><label for="sH">Größe (cm)</label><input id="sH" inputmode="decimal" value="${p.height || ''}"></div><div><label for="sW">Gewicht (kg)</label><input id="sW" inputmode="decimal" value="${String(latestWeight()).replace('.', ',')}"></div></div>
      <div><label for="sSex">Formel für Körperfett</label><select id="sSex"><option value="">Nicht schätzen</option><option value="m" ${p.sex === 'm' ? 'selected' : ''}>Männlich</option><option value="f" ${p.sex === 'f' ? 'selected' : ''}>Weiblich</option></select></div>
      <details><summary>Genauer mit Maßband (freiwillig)</summary><div class="two" style="grid-template-columns:1fr 1fr 1fr"><div><label for="tW">Taille</label><input id="tW" inputmode="decimal" placeholder="cm"></div><div><label for="tN">Hals</label><input id="tN" inputmode="decimal" placeholder="${last.neck || 'cm'}"></div><div><label for="tH">Hüfte</label><input id="tH" inputmode="decimal" placeholder="cm"></div></div></details>
      <div class="note"><b>So wird es vergleichbar</b><p class="sub">Enge Sportkleidung, helles Licht, ruhiger Hintergrund. Handy hochkant auf Hüfthöhe, du 2–3 m entfernt, ganz im Bild. Arme leicht abspreizen. Immer am gleichen Ort und zur gleichen Tageszeit.</p></div>
      <p class="warn sub" id="err" role="alert"></p><button class="btn main full" data-act="scanCamera">Kamera öffnen</button><p class="fine">Beim ersten Mal lädt die App etwa 15 MB für die Auswertung. WLAN ist sinnvoll.</p>`);
  }
  const numOf = (id) => { const v = parseFloat($(id).value.replace(',', '.')); return v > 0 ? v : null; };

  async function openCamera(facing = 'user') {
    const o = cam?.input || readForm(); if (!o) return;
    try { speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch { /* ohne Sprachausgabe geht es auch */ }
    closeCamera(); sheet.close();
    const el = document.createElement('dialog'); el.id = 'scan'; el.setAttribute('aria-label', 'Körper-Scan');
    el.innerHTML = '<video playsinline muted autoplay></video><div class="frame" aria-hidden="true"></div><div class="scanTop"><button class="btn" data-act="scanFlip">Kamera wechseln</button><button class="x" data-act="scanClose" aria-label="Abbrechen">×</button></div><div class="scanMsg"><p role="status" aria-live="assertive">Kamera startet …</p><button class="btn main" data-act="scanGo" hidden>Jetzt starten</button></div>';
    document.body.append(el); el.showModal();
    const me = cam = { el, input: o, facing, on: true, go: false }; el.addEventListener('cancel', (e) => { e.preventDefault(); closeCamera(); });
    const say = (t, loud) => { if (!me.on) return; el.querySelector('p').textContent = t; if (loud) try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'de-DE'; speechSynthesis.speak(u); } catch { /* s. o. */ } };
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotFoundError' });
      me.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } } });
      if (!me.on) return stop(me);
      const v = el.querySelector('video'); v.srcObject = me.stream; v.style.transform = facing === 'user' ? 'scaleX(-1)' : ''; await v.play();
      try { me.lock = await navigator.wakeLock?.request('screen'); } catch { /* nur Komfort */ }
      say('Auswertung wird geladen …'); const pl = await loadPose(); if (!me.on) return;
      el.querySelector('[data-act=scanGo]').hidden = false;
      const cv = document.createElement('canvas'), grab = (h) => { const k = h / v.videoHeight; const w = v.videoWidth * k; cv.width = Math.ceil(w / 16) * 16; cv.height = h; cv.getContext('2d').drawImage(v, (cv.width - w) / 2, 0, w, h); return cv; }; // MediaPipe stürzt bei Breiten ab, die nicht durch 16 teilbar sind
      // Warten, bis die Person stillsteht und vollständig zu sehen ist.
      for (let good = 0, lastMsg = ''; me.on && !me.go && good < 4;) {
        const { lm } = detect(pl, grab(480)), see = (i) => lm[i].visibility > 0.5 && lm[i].y > 0.015 && lm[i].y < 0.985 && lm[i].x > 0.02 && lm[i].x < 0.98;
        let msg; if (!lm) msg = 'Stell dich ins Bild'; else if (![0, 27, 28].every(see)) msg = 'Geh weiter zurück, bis Kopf und Füße zu sehen sind'; else if (lm[27].y - lm[0].y < 0.45) msg = 'Komm etwas näher'; else msg = 'Gut so, bleib stehen';
        good = msg.startsWith('Gut') ? good + 1 : 0; if (msg !== lastMsg) say(msg, true); lastMsg = msg; await sleep(350);
      }
      if (!me.on) return;
      el.querySelector('[data-act=scanGo]').hidden = true; say('Arme leicht abspreizen. Es geht los in drei, zwei, eins.', true); await sleep(me.quick ?? 5200);
      say('Dreh dich jetzt langsam einmal ganz um dich selbst.', true); el.classList.add('rec'); el.dispatchEvent(new Event('rec'));
      const blobs = [], t0 = performance.now(), marks = [[0.5, 'Halbzeit'], [0.85, 'Gleich geschafft']];
      while (me.on && performance.now() - t0 < TURN) {
        const at = performance.now(); blobs.push(await new Promise((r) => grab(960).toBlob(r, 'image/jpeg', 0.85)));
        if (marks.length && at - t0 > marks[0][0] * TURN) say(marks.shift()[1], true);
        await sleep(Math.max(0, EVERY - (performance.now() - at)));
      }
      if (!me.on) return;
      el.classList.remove('rec'); say('Fertig. Du kannst dich entspannen.', true); stop(me); v.style.visibility = 'hidden';
      await evaluate(pl, blobs, me, say);
    } catch (e) {
      if (!me.on) return;
      stop(me); el.querySelector('[data-act=scanGo]').hidden = true;
      say(e.name === 'NotAllowedError' ? 'Die Kamera ist nicht erlaubt. Erlaube sie in den iPhone-Einstellungen für Safari und versuch es noch einmal.' : e.name === 'NotFoundError' ? 'Keine Kamera gefunden.' : 'Das hat nicht geklappt. Prüfe die Internetverbindung und versuch es noch einmal.');
    }
  }
  function readForm() {
    const height = numOf('#sH'), weight = numOf('#sW'), err = (m) => { $('#err').textContent = m; };
    if (!(height >= 120 && height <= 230)) return err('Bitte gib deine Größe in cm ein.');
    if (weight && !(weight >= 30 && weight <= 250)) return err('Bitte prüfe das Gewicht.');
    const tape = { waist: numOf('#tW'), neck: numOf('#tN'), hip: numOf('#tH') };
    S.profile = { ...S.profile, height, sex: $('#sSex').value }; save('profile');
    return { height, weight, sex: S.profile.sex, tape: tape.waist ? tape : null };
  }
  const stop = (c) => { c.stream?.getTracks().forEach((t) => t.stop()); c.lock?.release?.().catch(() => {}); };
  function closeCamera() { if (!cam) return; cam.on = false; stop(cam); try { speechSynthesis.cancel(); } catch { /* egal */ } cam.el.remove(); cam = null; }

  async function evaluate(pl, blobs, me, say) {
    const frames = [];
    for (let i = 0; i < blobs.length && me.on; i++) {
      const img = await createImageBitmap(blobs[i]), c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); img.close();
      const d = detect(pl, c), f = d.lm && d.mask ? M.measureFrame(d.lm, d.mask, d.W, d.H) : null;
      if (f) f.box = { top: f.b.top / d.H, h: f.b.h / d.H, x: (d.lm[23].x + d.lm[24].x) / 2 }; frames.push(f);
      say(`Wird ausgewertet: ${Math.round((i + 1) / blobs.length * 100)} %`); await sleep(0);
    }
    if (!me.on) return;
    const a = M.anchors(frames), m = a.error ? a : M.measure(frames, a, me.input.height);
    if (m.error) return failed(m.error, me);
    // Alle Ansichten auf gleiche Körpergröße und Mitte bringen, damit Vergleiche deckungsgleich sind.
    const good = frames.filter((f) => f && !f.cut), mid = (k) => { const s = good.map((f) => f.box[k]).sort((x, y) => x - y); return s[s.length >> 1]; }, box = { top: mid('top'), h: mid('h') }, views = [];
    for (const i of M.viewIndices(a, VIEWS)) {
      const img = await createImageBitmap(blobs[i]), c = document.createElement('canvas'), k = 760 / (box.h * img.height), x = frames[i]?.box.x ?? 0.5; c.width = 480; c.height = 853;
      const g = c.getContext('2d'); g.fillStyle = '#16233e'; g.fillRect(0, 0, 480, 853); g.drawImage(img, 240 - x * img.width * k, 46 - box.top * img.height * k, img.width * k, img.height * k); img.close();
      views.push(await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82)));
    }
    if (!me.on) return;
    const { height, weight, sex, tape } = me.input, id = 's' + Date.now();
    try { await store.set('scan:' + id, lock ? await K.seal(views, key) : views); } catch { return failed('Der Speicher reicht nicht. Lösche ältere Scans und versuch es noch einmal.', me); }
    S.scans.push({ id, date: today(), height, weight, sex, tape, m }); await save('scans'); closeCamera(); render(); viewer(id);
  }
  function failed(msg, me) { closeCamera(); cam = null; openSheet('Noch einmal versuchen', `<p>${msg}</p><button class="btn main full" data-act="scanStart">Neuer Versuch</button>`); void me; }

  // ---------- Ansehen und vergleichen ----------
  let left, right, angle = 0, sets = {};
  const free = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; sets = {}; };
  async function pics(id) { if (!sets[id]) { const raw = await store.get('scan:' + id), b = K.sealed(raw) ? await K.unseal(raw, key) : raw; sets[id] = (b || []).map((x) => { const u = URL.createObjectURL(x); urls.push(u); return u; }); } return sets[id]; }
  async function viewer(id) {
    const n = S.scans.length; if (!n) return sheet.close();
    right = id || right || S.scans.at(-1).id; if (!S.scans.some((s) => s.id === right)) right = S.scans.at(-1).id;
    if (!S.scans.some((s) => s.id === left) || left === right) left = S.scans.find((s) => s.id !== right)?.id;
    const A = S.scans.find((s) => s.id === left), B = S.scans.find((s) => s.id === right), ids = [A, B].filter(Boolean), all = await Promise.all(ids.map((s) => pics(s.id))).catch(() => null);
    if (locked()) return free();
    if (!all) return toast('Die Bilder konnten nicht geöffnet werden.');
    const opt = (sel, other) => S.scans.map((s) => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''} ${s.id === other ? 'disabled' : ''}>${dateText(s.date, { day: 'numeric', month: 'short', year: '2-digit' })}</option>`).join('');
    openSheet(A ? 'Vergleich' : 'Dein Scan', `${A ? `<div class="two"><select id="scanL" aria-label="Früherer Scan">${opt(left, right)}</select><select id="scanR" aria-label="Späterer Scan">${opt(right, left)}</select></div>` : ''}
      <div class="${A ? 'two' : ''}">${ids.map((s, i) => (all[i].length ? `<img class="shot" data-i="${i}" alt="Scan vom ${dateText(s.date)}" src="${all[i][angle]}">` : '<p class="sub shot" style="padding:20px">Die Bilder dieses Scans sind auf diesem Gerät nicht vorhanden.</p>')).join('')}</div>
      <div><label for="angle">Drehen</label><input type="range" id="angle" min="0" max="${VIEWS - 1}" value="${angle}"></div>
      ${A ? `<table><tr><th>Maß</th><th>vorher</th><th>nachher</th><th>Änderung</th></tr>${diff(A, B).map((d) => `<tr><td>${NAMES[d.k].split(' (')[0]}</td><td>${L.fmt1(A.m[d.k])}</td><td>${L.fmt1(B.m[d.k])}</td><td>${d.sure ? `${d.d > 0 ? '+' : '−'}${cm(Math.abs(d.d))}` : 'nicht sicher'}</td></tr>`).join('')}</table><p class="fine">„Nicht sicher“ heißt: Der Unterschied ist so klein, dass er auch an Haltung, Kleidung oder Messfehlern liegen kann.</p>` : ''}
      <h2>${dateText(B.date)}</h2><div>${facts(B)}</div><p class="fine">Umfänge sind aus Vorder- und Seitenansicht geschätzt. Körperfett und Muskelmasse sind Rechenwerte und können deutlich danebenliegen. Aussagekräftig ist der Verlauf über Wochen.</p>
      <button class="btn danger full" data-act="scanDelete" data-v="${B.id}">Scan vom ${dateText(B.date, { day: 'numeric', month: 'long' })} löschen</button>`);
    sheet.dataset.scan = '1'; $('#angle').oninput = (e) => { angle = +e.target.value; sheet.querySelectorAll('img.shot').forEach((im) => { im.src = all[im.dataset.i][angle]; }); };
    for (const [sel, set] of [['#scanL', (v) => { left = v; }], ['#scanR', (v) => { right = v; }]]) if ($(sel)) $(sel).onchange = (e) => { set(e.target.value); viewer(right); };
  }
  sheet.addEventListener('close', () => { if (sheet.dataset.scan) { delete sheet.dataset.scan; sheet.innerHTML = ''; free(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { closeCamera(); lockNow(); } });

  return { section, values, init, locked, gate, get cam() { return cam; }, actions: {
    scanStart: gate(start), scanCamera: gate(() => ($('#sH') ? openCamera() : start())), lockAsk: () => { next = null; ask(); }, lockOpen: unlock, lockSetup: setup, lockSave: saveLock, lockChange: gate(change), lockRecode: recode, lockOff: gate(remove), lockRemove: removeNow, lockForgot: forgot, lockNow, scanFlip: () => openCamera(cam?.facing === 'user' ? 'environment' : 'user'), scanClose: closeCamera, scanGo: () => { if (cam) cam.go = true; }, scanView: gate(() => viewer()),
    scanDelete: async (e) => { if (!confirm('Diesen Scan mit allen Bildern löschen?')) return; const id = e.dataset.v; S.scans = S.scans.filter((s) => s.id !== id); await store.del('scan:' + id); await save('scans'); render(); if (S.scans.length) viewer(); else sheet.close(); toast('Scan gelöscht'); },
  } };
}
