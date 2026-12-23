// Songs, beats and recorded sounds live in IndexedDB on this device. Nothing is uploaded.

const NAME = 'beatlab';
const STORES = ['beats', 'songs', 'audio', 'samples', 'meta'];
let db = null;
const memory = Object.fromEntries(STORES.map((s) => [s, new Map()]));
export let saving = true; // false when the browser refuses storage and work lasts only until it closes

export async function openStore() {
  try {
    db = await new Promise((ok, no) => {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => STORES.forEach((s) => r.result.objectStoreNames.contains(s) || r.result.createObjectStore(s));
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
      r.onblocked = () => no(new Error('blocked'));
    });
    navigator.storage?.persist?.().catch(() => {});
  } catch (e) {
    console.warn('No storage here', e);
    saving = false;
  }
}

function run(store, mode, fn) {
  return new Promise((ok, no) => {
    const tx = db.transaction(store, mode);
    const rq = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(rq?.result);
    tx.onabort = tx.onerror = () => no(tx.error);
  });
}
export const put = (s, id, v) => (db ? run(s, 'readwrite', (o) => o.put(v, id)) : Promise.resolve(memory[s].set(id, v)));
export const get = (s, id) => (db ? run(s, 'readonly', (o) => o.get(id)) : Promise.resolve(memory[s].get(id)));
export const all = (s) => (db ? run(s, 'readonly', (o) => o.getAll()) : Promise.resolve([...memory[s].values()]));
export const del = (s, id) => (db ? run(s, 'readwrite', (o) => o.delete(id)) : Promise.resolve(memory[s].delete(id)));
