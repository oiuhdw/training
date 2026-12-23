// Drehbare Körperfigur. Lädt Three.js und das Modell erst, wenn sie gebraucht werden.
import { fitBody } from './bodyfit.js';
export const MUSCLES = ['', 'frontdelt', 'sidedelt', 'reardelt', 'upperchest', 'lowerchest', 'biceps', 'triceps', 'forearms', 'upperabs', 'lowerabs', 'obliques', 'traps', 'midback', 'lats', 'lowerback', 'glutes', 'sideglute', 'quadmid', 'quadouter', 'quadinner', 'adductors', 'hamouter', 'haminner', 'calves', 'soleus', 'shins'];

let assets;
const load = () => assets ??= Promise.all([
  import('../vendor/three.module.min.js'),
  fetch('assets/body.dat').then((r) => { if (!r.ok) throw new Error('Modell fehlt'); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }),
]).then(([T, buf]) => {
  const [n, t] = new Uint32Array(buf, 0, 2); let o = 8;
  const pos = () => { const a = new Float32Array(new Int16Array(buf, o, n * 3)).map((x) => x / 32767); o += n * 6; return a; }, bytes = () => { const a = new Uint8Array(buf, o, n); o += n; return a; };
  const male = pos(), female = pos(), index = new Uint16Array(buf, o, t * 3); o += t * 6;
  return { T, n, male, female, index, mus: bytes(), shade: bytes(), groove: bytes(), arm: bytes() };
}).catch((e) => { assets = null; throw e; });

// shape: { sex: 'm'|'f'|'', height, waist, hip, shoulder, thigh }; onPick(muskel) beim Antippen ('' = daneben)
export async function mountBody(host, { onPick, shape = {} } = {}) {
  const { T, n, male, female, index, mus, shade, groove, arm } = await load();
  if (!host.isConnected) return null;
  const canvas = document.createElement('canvas');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  host.append(canvas);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 0.1, 20), geo = new T.BufferGeometry();
  geo.setIndex(new T.BufferAttribute(index, 1));
  const f3 = (k) => { const a = new T.BufferAttribute(new Float32Array(n * k), k); return a; }, posA = f3(3), col = f3(3), glow = f3(1);
  geo.setAttribute('position', posA); geo.setAttribute('color', col); geo.setAttribute('glow', glow);
  function setShape(s = {}) { const f = s.sex === 'f' ? 1 : s.sex === 'm' ? 0 : 0.3, mix = male.map((x, i) => x + (female[i] - x) * f); posA.array.set(fitBody(mix, arm, s)); posA.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere(); }
  setShape(shape);

  // Weiches Studiolicht als Spiegelung, dazu blaues Kantenlicht passend zum Design der App
  const room = new T.Scene(), panel = (x, y, z, w, h, c, i) => { const p = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); p.position.set(x, y, z); p.lookAt(0, 0, 0); room.add(p); };
  room.background = new T.Color(0x18223a); panel(3, 3, 3, 3, 4, 0xffffff, 5); panel(-4, 1, 1.5, 2, 5, 0x9db6ff, 3); panel(0, 5, 0, 5, 5, 0xe8efff, 2.2); panel(1.5, 1, -4, 4, 4, 0x6f8cff, 3);
  const pm = new T.PMREMGenerator(renderer), env = pm.fromScene(room, 0.04); pm.dispose(); room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  scene.environment = env.texture; scene.environmentIntensity = 0.55;
  const uni = { uGlow: { value: 0 } }, mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.05 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uGlow = uni.uGlow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; uniform float uGlow;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.2);
        totalEmissiveRadiance += vec3(0.30, 0.45, 1.0) * rim * 0.42;
        float g = smoothstep(0.25, 0.75, vGlow), edge = g * (1.0 - g) * 4.0;
        totalEmissiveRadiance += (diffuseColor.rgb * 0.55 * g + vec3(0.75, 0.86, 1.0) * edge * 0.9) * uGlow;`);
  };
  const mesh = new T.Mesh(geo, mat), pivot = new T.Group(); mesh.position.y = -0.5; pivot.add(mesh); scene.add(pivot);
  scene.add(new T.HemisphereLight(0xdfe9ff, 0x1c2744, 0.55));
  for (const [x, y, z, i, c] of [[1.7, 2.2, 1.7, 2.5, 0xffffff], [-2.4, 0.9, 0.7, 0.8, 0xa9bcff], [0.3, 1.5, -2.4, 1.6, 0x8aa2ff]]) { const l = new T.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); }
  // Schatten am Boden
  const sc = document.createElement('canvas'); sc.width = sc.height = 128; const g2 = sc.getContext('2d'), gr = g2.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(2,6,18,.75)'); gr.addColorStop(1, 'rgba(2,6,18,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
  const sTex = new T.CanvasTexture(sc), floor = new T.Mesh(new T.PlaneGeometry(0.62, 0.42), new T.MeshBasicMaterial({ map: sTex, transparent: true, depthWrite: false })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.501; pivot.add(floor);

  let chosen = '', yaw = 0, zoom = 1, px = 0, py = 0, raf = 0, alive = true, spin = 0, last = 0, t0 = 0;
  const far = () => 2.62 * Math.max(1, 0.4 / Math.max(0.1, cam.aspect)); // auf schmalen Flächen etwas weiter weg
  const limit = () => { zoom = Math.min(6, Math.max(1, zoom)); const h = 0.52 * (1 - 1 / zoom), w = 0.26 * (1 - 1 / zoom); px = Math.min(w, Math.max(-w, px)); py = Math.min(h, Math.max(-h, py)); canvas.style.touchAction = zoom > 1.02 ? 'none' : 'pan-y'; };
  const place = () => { pivot.rotation.y = yaw; pivot.updateMatrixWorld(true); cam.position.set(px, py, far() / zoom); cam.updateMatrixWorld(true); };
  const draw = (now) => {
    raf = 0; if (!alive) return; const dt = Math.min(50, now - last || 16); last = now;
    if (Math.abs(spin) > 0.0002 && !pts.size) { yaw += spin * dt; spin *= Math.exp(-dt / 260); ask(); }
    if (t0) { const k = Math.min(1, (now - t0) / 700); uni.uGlow.value = k < 1 ? 1 + Math.sin(k * Math.PI) * 1.1 : 1; if (k < 1) ask(); else t0 = 0; }
    place(); renderer.render(scene, cam);
  };
  const ask = () => { raf ||= requestAnimationFrame(draw); };
  const size = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); ask(); };
  const ro = new ResizeObserver(size); ro.observe(host);
  // Beim Entfernen aus der Seite den Grafikspeicher freigeben.
  const gone = new MutationObserver(() => { if (!host.isConnected) dispose(); }); gone.observe(document.body, { childList: true, subtree: true });
  function dispose() { if (!alive) return; alive = false; ro.disconnect(); gone.disconnect(); cancelAnimationFrame(raf); geo.dispose(); mat.dispose(); floor.geometry.dispose(); floor.material.dispose(); sTex.dispose(); env.dispose(); renderer.dispose(); renderer.forceContextLoss(); }

  const ray = new T.Raycaster(), pts = new Map(); let moved = 0, spread = 0, mid = null, lastTap = 0;
  const hit = (x, y, b) => {
    ray.setFromCamera(new T.Vector2((x - b.left) / b.width * 2 - 1, 1 - (y - b.top) / b.height * 2), cam);
    const f = ray.intersectObject(mesh)[0]?.face; return f ? [f.a, f.b, f.c].map((i) => mus[i]).find(Boolean) || 0 : 0;
  };
  // Trifft der Finger knapp daneben, zählt der nächste Muskel im Umkreis.
  const muscleAt = (e) => {
    place(); const b = canvas.getBoundingClientRect();
    for (const r of [0, 7, 14]) for (let i = 0; i < (r ? 8 : 1); i++) { const m = hit(e.clientX + r * Math.cos(i * Math.PI / 4), e.clientY + r * Math.sin(i * Math.PI / 4), b); if (m) return MUSCLES[m]; }
    return '';
  };
  // Ein Bildpunkt in Metern der Figur auf Höhe der Mitte
  const unit = () => 2 * Math.tan(cam.fov * Math.PI / 360) * far() / zoom / canvas.clientHeight;
  function zoomAt(k, x, y) { const b = canvas.getBoundingClientRect(), dx = x - b.left - b.width / 2, dy = b.top + b.height / 2 - y, u = unit(), z = zoom; zoom = Math.min(6, Math.max(1, zoom * k)); const v = u * (1 - z / zoom); px += dx * v; py += dy * v; limit(); ask(); }
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]); if (pts.size === 1) moved = 0; spread = 0; mid = null; spin = 0; });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1], dt = Math.max(1, e.timeStamp - p[2]); pts.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]); moved += Math.abs(dx) + Math.abs(dy);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (mid) { const u = unit(); px -= (m[0] - mid[0]) * u; py += (m[1] - mid[1]) * u; } if (spread) zoomAt(d / spread, m[0], m[1]); spread = d; mid = m; moved = 99; limit();
    } else if (pts.size === 1) { const k = 0.011 / Math.sqrt(zoom); yaw += dx * k; spin = 0.6 * spin + 0.4 * dx * k / dt; if (zoom > 1.02) { py += dy * unit(); limit(); } }
    ask();
  });
  const up = (e) => {
    const p = pts.get(e.pointerId), tap = pts.delete(e.pointerId) && !pts.size && moved < 8 && e.type === 'pointerup'; spread = 0; mid = null; if (p && e.timeStamp - p[2] > 80) spin = 0;
    if (tap) { spin = 0; if (e.timeStamp - lastTap < 300) { lastTap = 0; if (zoom > 1.5) { zoom = 1; px = py = 0; limit(); } else zoomAt(2.6, e.clientX, e.clientY); } else { lastTap = e.timeStamp; onPick?.(muscleAt(e)); } }
    ask();
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { if (!e.ctrlKey && zoom <= 1.02) return; e.preventDefault(); zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX, e.clientY); }, { passive: false });

  // Werte über die Nachbarpunkte weichzeichnen, damit Muskelgrenzen sauber statt gezackt sind
  function soften(a, k, passes) {
    for (let p = 0; p < passes; p++) {
      const sum = a.map((x) => x * 2), cnt = new Float32Array(n).fill(2);
      for (let t = 0; t < index.length; t += 3) for (let e = 0; e < 3; e++) { const u = index[t + e], v = index[t + (e + 1) % 3]; for (let c = 0; c < k; c++) sum[u * k + c] += a[v * k + c]; cnt[u]++; }
      a = sum.map((x, i) => x / cnt[(i / k) | 0]);
    }
    return a;
  }
  size(); limit();
  return {
    dispose, setShape: (s) => { setShape(s); ask(); }, turn: (to) => { yaw = to; spin = 0; ask(); }, get yaw() { return yaw; }, get zoom() { return zoom; },
    // Zum gewählten Muskel hin vergrößern, sonst zum Oberkörper
    zoomBy(k) {
      if (k > 1 && zoom < 1.02) { let sx = 0, sy = 0, c = 0; const id = MUSCLES.indexOf(chosen); if (id > 0) { place(); const v = new T.Vector3(); for (let i = 0; i < n; i += 3) if (mus[i] === id && posA.array[i * 3] > 0) { v.fromBufferAttribute(posA, i).applyMatrix4(mesh.matrixWorld); sx += v.x; sy += v.y; c++; } } zoom *= k; px = c ? sx / c * 0.6 : 0; py = c ? sy / c : 0.22; }
      else zoom *= k;
      limit(); ask();
    }, reset: () => { zoom = 1; px = py = 0; limit(); ask(); },
    select(m) { chosen = m; const id = MUSCLES.indexOf(m), on = m && id > 0; glow.array.set(on ? soften(Float32Array.from(mus, (x) => +(x === id)), 1, 2) : new Float32Array(n)); glow.needsUpdate = true; uni.uGlow.value = 0; t0 = on ? performance.now() : 0; ask(); },
    paint(colors = {}, base = '#8fa0c4') {
      const c = MUSCLES.map((m) => new T.Color(colors[m] || (m ? base : '#7888ac'))), raw = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const k = c[mus[i]]; raw[i * 3] = k.r; raw[i * 3 + 1] = k.g; raw[i * 3 + 2] = k.b; }
      const a = soften(raw, 3, 2);
      for (let i = 0; i < n; i++) { const s = shade[i] / 255 * (1 - 0.3 * groove[i] / 255); for (let k = 0; k < 3; k++) col.array[i * 3 + k] = a[i * 3 + k] * s; }
      col.needsUpdate = true; ask();
    },
  };
}
