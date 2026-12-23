/** In-memory adapter, same contract. Used by unit tests and as a last resort. */
export function createMemoryAdapter(stores) {
  const data = Object.fromEntries(stores.map((s) => [s, new Map()]));
  const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
  return {
    name: 'memory (not persistent)',
    async init() {},
    async get(store, id) {
      return clone(data[store].get(id) ?? null);
    },
    async getAll(store) {
      return [...data[store].values()].map(clone);
    },
    async put(store, record) {
      data[store].set(record.id, clone(record));
      return record;
    },
    async remove(store, id) {
      data[store].delete(id);
    },
    async clear(store) {
      data[store].clear();
    },
  };
}
