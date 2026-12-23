// Drehbare Körperfigur. Lädt Three.js und das Modell erst, wenn sie gebraucht werden.
export const MUSCLES = ['', 'shoulders', 'chest', 'biceps', 'triceps', 'forearms', 'abs', 'obliques', 'traps', 'lats', 'lowerback', 'glutes', 'quads', 'adductors', 'hamstrings', 'calves', 'shins'];

let assets;
const load = () => assets ??= Promise.all([
  import('../vendor/three.module.min.js'),
  fetch('assets/body.bin').then((r) => { if (!r.ok) throw new Error('Modell fehlt'); return r.arrayBuffer(); }),
]).then(([T, buf]) => {
  const [n, t] = new Uint32Array(buf, 0, 2);
  const pos = new Float32Array(new Int16Array(buf, 8, n * 3)).map((x) => x / 32767);
  const index = new Uint16Array(buf.slice(8 + n * 6, 8 + n * 6 + t * 6)), mus = new Uint8Array(buf, 8 + n * 6 + t * 6, n);
  return { T, n, pos, index, mus };
}).catch((e) => { assets = null; throw e; });

// colors: {muskel: '#hex'}; onPick(muskel) beim Antippen
export async function mountBody(host, { onPick } = {}) {
  const { T, n, pos, index, mus } = await load();
  if (!host.isConnected) return null;
  const canvas = document.createElement('canvas');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.append(canvas);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 0.1, 20), geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setIndex(new T.BufferAttribute(index, 1)); geo.computeVertexNormals();
  const col = new T.BufferAttribute(new Float32Array(n * 3), 3); geo.setAttribute('color', col);
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08 });
  const mesh = new T.Mesh(geo, mat), pivot = new T.Group(); mesh.position.y = -0.5; pivot.add(mesh); scene.add(pivot);
  scene.add(new T.HemisphereLight(0xdfe9ff, 0x25304c, 1.5));
  for (const [x, y, z, i] of [[1.5, 1.6, 2.2, 2.4], [-2.2, 0.8, 0.6, 1.1], [0.4, 1.4, -2.4, 1.6]]) { const l = new T.DirectionalLight(0xffffff, i); l.position.set(x, y, z); scene.add(l); }

  let yaw = 0, tilt = 0, zoom = 1, raf = 0, alive = true;
  const draw = () => { raf = 0; if (!alive) return; pivot.rotation.set(tilt, yaw, 0); cam.position.z = 2.62 / zoom; renderer.render(scene, cam); };
  const ask = () => { raf ||= requestAnimationFrame(draw); };
  const size = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); ask(); };
  const ro = new ResizeObserver(size); ro.observe(host);
  // Beim Entfernen aus der Seite den Grafikspeicher freigeben.
  const gone = new MutationObserver(() => { if (!host.isConnected) dispose(); }); gone.observe(document.body, { childList: true, subtree: true });
  function dispose() { if (!alive) return; alive = false; ro.disconnect(); gone.disconnect(); cancelAnimationFrame(raf); geo.dispose(); mat.dispose(); renderer.dispose(); renderer.forceContextLoss(); }

  const ray = new T.Raycaster(), pts = new Map(); let moved = 0, spread = 0;
  const muscleAt = (e) => {
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam);
    const f = ray.intersectObject(mesh)[0]?.face; if (!f) return '';
    const m = [f.a, f.b, f.c].map((i) => mus[i]).find(Boolean); return MUSCLES[m || 0];
  };
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; spread = 0; });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (spread) zoom = Math.min(2.2, Math.max(1, zoom * d / spread)); spread = d; moved = 99; }
    else { yaw += dx * 0.011; }
    ask();
  });
  const up = (e) => { const tap = pts.delete(e.pointerId) && !pts.size && moved < 8 && e.type === 'pointerup'; if (tap) { const m = muscleAt(e); if (m) onPick?.(m); } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  size();
  return {
    dispose, turn: (to) => { yaw = to; tilt = 0; ask(); }, get yaw() { return yaw; },
    paint(colors = {}, base = '#8d9ab5') {
      const c = MUSCLES.map((m) => new T.Color(colors[m] || (m ? base : '#76829c')));
      let cur = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const k = c[mus[i]]; cur[i * 3] = k.r; cur[i * 3 + 1] = k.g; cur[i * 3 + 2] = k.b; }
      // Zwei Glättungsdurchgänge, damit die Muskelgrenzen weich statt gezackt aussehen.
      for (let pass = 0; pass < 2; pass++) {
        const sum = cur.map((x) => x * 2), cnt = new Float32Array(n).fill(2);
        for (let t = 0; t < index.length; t += 3) for (let e = 0; e < 3; e++) { const a = index[t + e], b = index[t + (e + 1) % 3]; for (let k = 0; k < 3; k++) sum[a * 3 + k] += cur[b * 3 + k]; cnt[a]++; }
        cur = sum.map((x, i) => x / cnt[(i / 3) | 0]);
      }
      col.array.set(cur);
      col.needsUpdate = true; ask();
    },
  };
}
