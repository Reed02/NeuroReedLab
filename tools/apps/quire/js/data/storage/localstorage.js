/**
 * localStorage fallback adapter. Same contract as the IndexedDB adapter.
 * Used only when IndexedDB is unavailable (e.g. some private-browsing modes).
 * Each store is one JSON object keyed by record id.
 */
export function createLocalStorageAdapter(stores, prefix = 'quire:') {
  const key = (store) => prefix + store;
  const read = (store) => {
    try {
      return JSON.parse(localStorage.getItem(key(store)) || '{}');
    } catch {
      return {};
    }
  };
  const write = (store, map) => localStorage.setItem(key(store), JSON.stringify(map)); // throws on quota

  return {
    name: 'localStorage',
    async init() {
      const probe = prefix + '__probe';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      for (const s of stores) if (localStorage.getItem(key(s)) === null) write(s, {});
    },
    async get(store, id) {
      return read(store)[id] ?? null;
    },
    async getAll(store) {
      return Object.values(read(store));
    },
    async put(store, record) {
      const map = read(store);
      map[record.id] = record;
      write(store, map);
      return record;
    },
    async remove(store, id) {
      const map = read(store);
      delete map[id];
      write(store, map);
    },
    async clear(store) {
      write(store, {});
    },
  };
}
