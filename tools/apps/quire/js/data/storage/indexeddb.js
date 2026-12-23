/**
 * IndexedDB storage adapter.
 *
 * Adapter contract (shared by every adapter, including a future Supabase one):
 *   name: string
 *   init(): Promise<void>
 *   get(store, id): Promise<object|null>
 *   getAll(store): Promise<object[]>
 *   put(store, record): Promise<object>      // resolves only after the write is durable
 *   remove(store, id): Promise<void>
 *   clear(store): Promise<void>
 */

const DB_NAME = 'quire';
const DB_VERSION = 2; // v2 adds references, examples, userTemplates

export function createIndexedDbAdapter(stores) {
  let db = null;

  const request = (req) =>
    new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

  /** Runs fn inside a transaction and resolves when the transaction commits. */
  const tx = (store, mode, fn) =>
    new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      let result;
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Transaction aborted'));
      Promise.resolve(fn(t.objectStore(store))).then((r) => (result = r), reject);
    });

  return {
    name: 'IndexedDB',
    async init() {
      if (!('indexedDB' in globalThis)) throw new Error('IndexedDB not available');
      const open = indexedDB.open(DB_NAME, DB_VERSION);
      open.onupgradeneeded = () => {
        const upgradeDb = open.result;
        for (const name of stores) {
          if (!upgradeDb.objectStoreNames.contains(name)) upgradeDb.createObjectStore(name, { keyPath: 'id' });
        }
      };
      db = await request(open);
    },
    get: (store, id) => tx(store, 'readonly', (os) => request(os.get(id)).then((r) => r ?? null)),
    getAll: (store) => tx(store, 'readonly', (os) => request(os.getAll())),
    put: (store, record) => tx(store, 'readwrite', (os) => request(os.put(record)).then(() => record)),
    remove: (store, id) => tx(store, 'readwrite', (os) => request(os.delete(id)).then(() => undefined)),
    clear: (store) => tx(store, 'readwrite', (os) => request(os.clear()).then(() => undefined)),
  };
}
