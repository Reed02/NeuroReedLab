/**
 * Supabase storage adapter. Same contract as the IndexedDB adapter, so the
 * repository and UI don't know which one is in use.
 *
 * App records use camelCase; tables use snake_case. The mappers below are the
 * only place that knows both. Row-level security limits every query to the
 * signed-in user's rows; owner_id is also filtered explicitly so intent is clear.
 */

const PAGE = 1000; // PostgREST's default maximum rows per request

const DOC_COLUMNS =
  'id, project_id, title, type_id, template_id, template_version, brief, content_html, plain_text, word_count, tags, status, archived, schema_version, created_at, updated_at, last_opened_at';
const PROJECT_COLUMNS = 'id, name, description, instructions, archived, schema_version, created_at, updated_at';

const MAPPERS = {
  documents: {
    table: 'documents',
    columns: DOC_COLUMNS,
    toRow: (d, ownerId) => ({
      id: d.id,
      owner_id: ownerId,
      project_id: d.projectId ?? null,
      title: d.title ?? 'Untitled document',
      type_id: d.typeId ?? 'blank',
      template_id: d.templateId ?? null,
      template_version: d.templateVersion ?? null,
      brief: d.brief ?? '',
      content_html: d.contentHtml ?? '',
      plain_text: d.plainText ?? '',
      word_count: d.wordCount ?? 0,
      tags: d.tags ?? [],
      status: d.status ?? 'draft',
      archived: !!d.archived,
      schema_version: d.schemaVersion ?? 1,
      created_at: d.createdAt,
      updated_at: d.updatedAt,
      last_opened_at: d.lastOpenedAt ?? null,
    }),
    fromRow: (r) => ({
      id: r.id,
      projectId: r.project_id,
      title: r.title,
      typeId: r.type_id,
      templateId: r.template_id,
      templateVersion: r.template_version,
      brief: r.brief,
      contentHtml: r.content_html,
      plainText: r.plain_text,
      wordCount: r.word_count,
      tags: r.tags ?? [],
      status: r.status,
      archived: r.archived,
      schemaVersion: r.schema_version,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      lastOpenedAt: r.last_opened_at,
    }),
  },
  projects: {
    table: 'projects',
    columns: PROJECT_COLUMNS,
    toRow: (p, ownerId) => ({
      id: p.id,
      owner_id: ownerId,
      name: p.name,
      description: p.description ?? '',
      instructions: p.instructions ?? '',
      archived: !!p.archived,
      schema_version: p.schemaVersion ?? 1,
      created_at: p.createdAt,
      updated_at: p.updatedAt,
    }),
    fromRow: (r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      instructions: r.instructions,
      archived: r.archived,
      schemaVersion: r.schema_version,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }),
  },
  // Phase 3 collections: a few indexed columns plus the rest of the record as jsonb.
  references: jsonbMapper('reference_items', { withProject: true }),
  examples: jsonbMapper('examples'),
  userTemplates: jsonbMapper('user_templates'),
};

function jsonbMapper(table, { withProject = false } = {}) {
  return {
    table,
    columns: `id, ${withProject ? 'project_id, ' : ''}data, created_at, updated_at`,
    toRow: (r, ownerId) => {
      const { id, projectId, createdAt, updatedAt, ...data } = r;
      return { id, owner_id: ownerId, ...(withProject ? { project_id: projectId ?? null } : {}), data, created_at: createdAt, updated_at: updatedAt };
    },
    fromRow: (row) => ({ ...row.data, id: row.id, ...(withProject ? { projectId: row.project_id } : {}), createdAt: row.created_at, updatedAt: row.updated_at }),
  };
}

/** Postgres returns timestamps as "+00:00"; the app compares ISO strings, so normalise. */
const iso = (v) => (v ? new Date(v).toISOString() : v);
const normaliseDates = (o) => {
  for (const k of ['createdAt', 'updatedAt', 'lastOpenedAt']) if (k in o && o[k]) o[k] = iso(o[k]);
  return o;
};

const check = ({ data, error }) => {
  if (error) throw new Error(error.message || 'Database request failed');
  return data;
};

export function createSupabaseAdapter({ client, userId }) {
  if (!client || !userId) throw new Error('Supabase adapter needs a client and a signed-in user');

  const settings = {
    async get() {
      const row = check(await client.from('user_preferences').select('data').eq('owner_id', userId).maybeSingle());
      return row ? { ...row.data, id: 'app' } : null;
    },
    async put(record) {
      const { id: _id, ...data } = record;
      check(await client.from('user_preferences').upsert({ owner_id: userId, data, updated_at: new Date().toISOString() }, { onConflict: 'owner_id' }));
      return record;
    },
    async clear() {
      check(await client.from('user_preferences').delete().eq('owner_id', userId));
    },
  };

  const mapperFor = (store) => {
    const m = MAPPERS[store];
    if (!m) throw new Error(`Unknown store: ${store}`);
    return m;
  };

  return {
    name: 'Supabase',
    async init() {
      // Cheap round trip that fails fast on a wrong URL/key or a missing migration.
      check(await client.from('projects').select('id').eq('owner_id', userId).limit(1));
    },
    async get(store, id) {
      if (store === 'settings') return settings.get();
      const m = mapperFor(store);
      const row = check(await client.from(m.table).select(m.columns).eq('owner_id', userId).eq('id', id).maybeSingle());
      return row ? normaliseDates(m.fromRow(row)) : null;
    },
    async getAll(store) {
      if (store === 'settings') {
        const s = await settings.get();
        return s ? [s] : [];
      }
      const m = mapperFor(store);
      const out = [];
      for (let from = 0; ; from += PAGE) {
        const rows = check(await client.from(m.table).select(m.columns).eq('owner_id', userId).order('id').range(from, from + PAGE - 1));
        out.push(...rows.map((r) => normaliseDates(m.fromRow(r))));
        if (rows.length < PAGE) break;
      }
      return out;
    },
    async put(store, record) {
      if (store === 'settings') return settings.put(record);
      const m = mapperFor(store);
      check(await client.from(m.table).upsert(m.toRow(record, userId), { onConflict: 'id' }));
      return record;
    },
    async remove(store, id) {
      if (store === 'settings') return settings.clear();
      const m = mapperFor(store);
      check(await client.from(m.table).delete().eq('owner_id', userId).eq('id', id));
    },
    async clear(store) {
      if (store === 'settings') return settings.clear();
      const m = mapperFor(store);
      check(await client.from(m.table).delete().eq('owner_id', userId));
    },
  };
}

export const _test = { MAPPERS };
