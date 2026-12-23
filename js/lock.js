// Verschlüsselung für Scan-Bilder. Ein zufälliger Schlüssel sperrt die Bilder, der Code sperrt diesen Schlüssel.
const C = globalThis.crypto, AES = 'AES-GCM', rnd = (n) => C.getRandomValues(new Uint8Array(n));
export const ITER = 600000;
export const validCode = (c) => /^\d{6,32}$/.test(c);
async function fromCode(code, salt, iter) {
  const base = await C.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
  return C.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: AES, length: 256 }, false, ['encrypt', 'decrypt']);
}
const importRaw = (raw) => C.subtle.importKey('raw', raw, AES, false, ['encrypt', 'decrypt']);
async function wrap(raw, code, iter) { const salt = rnd(16), iv = rnd(12); return { salt, iv, iter, box: await C.subtle.encrypt({ name: AES, iv }, await fromCode(code, salt, iter), raw), fails: 0, until: 0 }; }
async function unwrap(lock, code) { return C.subtle.decrypt({ name: AES, iv: lock.iv }, await fromCode(code, lock.salt, lock.iter), lock.box); }
export async function create(code, iter = ITER) { const raw = rnd(32); return { lock: await wrap(raw, code, iter), key: await importRaw(raw) }; }
// Liefert den Schlüssel oder null bei falschem Code.
export async function open(lock, code) { try { return await importRaw(await unwrap(lock, code)); } catch { return null; } }
export async function recode(lock, old, code) { try { return await wrap(await unwrap(lock, old), code, lock.iter); } catch { return null; } }
// Nach 5 Fehlversuchen wird die Wartezeit immer länger, höchstens 15 Minuten.
export const pause = (fails) => (fails < 5 ? 0 : Math.min(900, 30 * 2 ** (fails - 5)) * 1000);

export const sealed = (views) => !!views?.length && !(views[0] instanceof Blob);
export const seal = (views, key) => Promise.all(views.map(async (b) => { const iv = rnd(12); return { iv, ct: await C.subtle.encrypt({ name: AES, iv }, key, await b.arrayBuffer()) }; }));
export const unseal = (views, key) => Promise.all(views.map(async (v) => new Blob([await C.subtle.decrypt({ name: AES, iv: v.iv }, key, v.ct)], { type: 'image/jpeg' })));
