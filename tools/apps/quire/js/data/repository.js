/**
 * Repository: the only module the UI talks to for data.
 *
 * It hides which storage adapter is in use, stamps ids/timestamps/schema
 * versions, keeps derived fields (word count, plain text) up to date, and
 * emits change events. Swapping IndexedDB for Supabase later means writing a
 * new adapter with the same five methods; nothing above this file changes.
 */
import { createIndexedDbAdapter } from './storage/indexeddb.js';
import { createLocalStorageAdapter } from './storage/localstorage.js';
import { createMemoryAdapter } from './storage/memory.js';
import { uid, nowIso, htmlToText, countWords } from '../core/util.js';

export const SCHEMA_VERSION = 1;
export const STORES = ['documents', 'projects', 'settings', 'references', 'examples', 'userTemplates'];

export const DEFAULT_SETTINGS = Object.freeze({
  id: 'app',
  theme: 'system', // 'light' | 'dark' | 'system'
  editorFont: 'serif', // 'serif' | 'sans' | 'mono'
  editorFontSize: 18,
  editorLineHeight: 1.7,
  editorWidth: 720,
  recentTemplates: [], // [{ typeId, usedAt }]
  citationStyle: 'apa',
  researchSource: 'crossref',
  openAlexKey: '', // the user's own free OpenAlex key (stored with their settings)
});

export function createRepository({ adapter } = {}) {
  let store = adapter || null;
  const listeners = new Set();
  const emit = (type, payload) => listeners.forEach((fn) => fn({ type, payload }));

  async function init() {
    if (store) return store.init();
    const candidates = [createIndexedDbAdapter(STORES), createLocalStorageAdapter(STORES), createMemoryAdapter(STORES)];
    for (const c of candidates) {
      try {
        await c.init();
        store = c;
        return;
      } catch (err) {
        console.warn(`[repository] ${c.name} unavailable:`, err);
      }
    }
  }

  const withDerived = (doc) => {
    const text = htmlToText(doc.contentHtml || '');
    return { ...doc, plainText: text, wordCount: countWords(text) };
  };

  // ---------- Documents ----------
  const documents = {
    async list({ includeArchived = false } = {}) {
      const all = await store.getAll('documents');
      return all.filter((d) => includeArchived || !d.archived).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    get: (id) => store.get('documents', id),
    async create(fields) {
      const t = nowIso();
      const doc = withDerived({
        id: uid('doc'),
        schemaVersion: SCHEMA_VERSION,
        title: 'Untitled document',
        typeId: 'blank',
        templateId: 'blank',
        templateVersion: null,
        projectId: null,
        brief: '',
        contentHtml: '',
        tags: [],
        status: 'draft',
        archived: false,
        createdAt: t,
        updatedAt: t,
        lastOpenedAt: t,
        ...fields,
      });
      await store.put('documents', doc);
      emit('documents', { action: 'create', id: doc.id });
      return doc;
    },
    /** Merges changes; `touch:false` updates without bumping updatedAt (e.g. lastOpenedAt). */
    async update(id, changes, { touch = true } = {}) {
      const current = await store.get('documents', id);
      if (!current) throw new Error(`Document ${id} not found`);
      const next = withDerived({ ...current, ...changes, id, updatedAt: touch ? nowIso() : current.updatedAt });
      await store.put('documents', next);
      emit('documents', { action: 'update', id });
      return next;
    },
    async duplicate(id) {
      const src = await store.get('documents', id);
      if (!src) throw new Error(`Document ${id} not found`);
      const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = src;
      return documents.create({ ...rest, title: `${src.title} (copy)`, archived: false });
    },
    async remove(id) {
      await store.remove('documents', id);
      emit('documents', { action: 'remove', id });
    },
    async search(query, opts) {
      const q = query.trim().toLowerCase();
      const all = await documents.list(opts);
      if (!q) return all;
      return all.filter(
        (d) => d.title.toLowerCase().includes(q) || (d.plainText || '').toLowerCase().includes(q) || d.tags.some((t) => t.toLowerCase().includes(q)),
      );
    },
  };

  // ---------- Projects ----------
  const projects = {
    async list({ includeArchived = false } = {}) {
      const all = await store.getAll('projects');
      return all.filter((p) => includeArchived || !p.archived).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    get: (id) => store.get('projects', id),
    async create(fields) {
      if (!fields?.name?.trim()) throw new Error('A project needs a name');
      const t = nowIso();
      const project = {
        id: uid('prj'),
        schemaVersion: SCHEMA_VERSION,
        name: fields.name.trim(),
        description: '',
        instructions: '', // project context, will be supplied to AI workflows in Phase 2
        archived: false,
        createdAt: t,
        updatedAt: t,
        ...fields,
        name: fields.name.trim(),
      };
      await store.put('projects', project);
      emit('projects', { action: 'create', id: project.id });
      return project;
    },
    async update(id, changes) {
      const current = await store.get('projects', id);
      if (!current) throw new Error(`Project ${id} not found`);
      const next = { ...current, ...changes, id, updatedAt: nowIso() };
      await store.put('projects', next);
      emit('projects', { action: 'update', id });
      return next;
    },
    /** Deletes the project; its documents are kept and become unassigned. */
    async remove(id) {
      const docs = (await documents.list({ includeArchived: true })).filter((d) => d.projectId === id);
      for (const d of docs) await documents.update(d.id, { projectId: null }, { touch: false });
      for (const r of (await references.list()).filter((x) => x.projectId === id)) await references.update(r.id, { projectId: null });
      await store.remove('projects', id);
      emit('projects', { action: 'remove', id });
    },
    async documentsIn(id) {
      return (await documents.list()).filter((d) => d.projectId === id);
    },
  };

  // ---------- Simple collections (references, examples, user templates) ----------
  function collection(storeName, prefix, { derive = (r) => r, sortKey = 'updatedAt' } = {}) {
    const api = {
      async list() {
        const all = await store.getAll(storeName);
        return all.sort((a, b) => String(b[sortKey] ?? '').localeCompare(String(a[sortKey] ?? '')));
      },
      get: (id) => store.get(storeName, id),
      async create(fields) {
        const t = nowIso();
        const rec = derive({ schemaVersion: SCHEMA_VERSION, createdAt: t, updatedAt: t, ...fields, id: fields?.id || uid(prefix) });
        await store.put(storeName, rec);
        emit(storeName, { action: 'create', id: rec.id });
        return rec;
      },
      async update(id, changes) {
        const current = await store.get(storeName, id);
        if (!current) throw new Error(`${storeName} item ${id} not found`);
        const next = derive({ ...current, ...changes, id, updatedAt: nowIso() });
        await store.put(storeName, next);
        emit(storeName, { action: 'update', id });
        return next;
      },
      async remove(id) {
        await store.remove(storeName, id);
        emit(storeName, { action: 'remove', id });
      },
    };
    return api;
  }

  const references = collection('references', 'ref', {
    derive: (r) => ({ authors: [], tags: [], projectId: null, verification: { status: 'unverified', source: null, checkedAt: null }, ...r }),
  });
  const examples = collection('examples', 'ex', {
    derive: (e) => {
      const text = htmlToText(e.contentHtml || '');
      return { source: {}, ...e, plainText: text, wordCount: countWords(text) };
    },
  });
  const userTemplates = collection('userTemplates', 'tpl', { derive: (t) => ({ sections: [], ...t }) });

  // ---------- Settings ----------
  const settings = {
    async get() {
      return { ...DEFAULT_SETTINGS, ...((await store.get('settings', 'app')) || {}) };
    },
    async update(changes) {
      const next = { ...(await settings.get()), ...changes, id: 'app' };
      await store.put('settings', next);
      emit('settings', next);
      return next;
    },
    async recordTemplateUse(typeId) {
      if (!typeId || typeId === 'blank') return;
      const s = await settings.get();
      const recent = [{ typeId, usedAt: nowIso() }, ...s.recentTemplates.filter((r) => r.typeId !== typeId)].slice(0, 6);
      await settings.update({ recentTemplates: recent });
    },
  };

  // ---------- Backup ----------
  async function exportAll() {
    return {
      app: 'quire',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: nowIso(),
      documents: await store.getAll('documents'),
      projects: await store.getAll('projects'),
      settings: await store.getAll('settings'),
      references: await store.getAll('references'),
      examples: await store.getAll('examples'),
      userTemplates: await store.getAll('userTemplates'),
    };
  }

  async function importAll(data, { replace = false } = {}) {
    if (!data || data.app !== 'quire' || !Array.isArray(data.documents) || !Array.isArray(data.projects)) {
      throw new Error('This file is not a Quire backup.');
    }
    if (replace) for (const s of STORES) await store.clear(s);
    for (const p of data.projects) if (p?.id && p?.name) await store.put('projects', p);
    for (const d of data.documents) if (d?.id) await store.put('documents', withDerived({ tags: [], archived: false, ...d }));
    for (const s of data.settings || []) if (s?.id === 'app') await store.put('settings', s);
    for (const name of ['references', 'examples', 'userTemplates']) for (const r of data[name] || []) if (r?.id) await store.put(name, r);
    emit('references', { action: 'import' });
    emit('userTemplates', { action: 'import' });
    emit('documents', { action: 'import' });
    emit('projects', { action: 'import' });
    return { documents: data.documents.length, projects: data.projects.length };
  }

  async function clearAll() {
    for (const s of STORES) await store.clear(s);
    emit('documents', { action: 'clear' });
    emit('projects', { action: 'clear' });
    emit('references', { action: 'clear' });
    emit('userTemplates', { action: 'clear' });
  }

  return {
    init,
    get backendName() {
      return store?.name ?? 'none';
    },
    get isPersistent() {
      return !!store && !store.name.startsWith('memory');
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    documents,
    projects,
    settings,
    references,
    examples,
    userTemplates,
    exportAll,
    importAll,
    clearAll,
  };
}
