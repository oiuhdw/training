// Alles liegt in der Browser-Datenbank dieses Geräts.
let db, memory = null;
const open = () => db ??= new Promise((ok, no) => {
  const r = indexedDB.open('training', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = async (mode, fn) => {
  const d = await open();
  return new Promise((ok, no) => {
    const t = d.transaction('kv', mode), q = fn(t.objectStore('kv'));
    t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error);
  });
};
export const useMemory = () => { memory = {}; }; // Beispielmodus: nichts wird gespeichert
export const get = (k) => (memory ? Promise.resolve(memory[k]) : run('readonly', (s) => s.get(k)));
export const set = (k, v) => (memory ? Promise.resolve(void (memory[k] = v)) : run('readwrite', (s) => s.put(v, k)));
export const del = (k) => (memory ? Promise.resolve(void delete memory[k]) : run('readwrite', (s) => s.delete(k)));
export const clear = () => run('readwrite', (s) => s.clear());
