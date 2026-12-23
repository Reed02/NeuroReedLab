/**
 * Copies documents and projects saved in this browser (IndexedDB/localStorage)
 * into the signed-in account. Records get fresh ids so the same browser data
 * can be copied into more than one account without collisions; project links
 * are remapped. Local data is left untouched.
 */
import { uid } from '../core/util.js';

export async function readLocalData(localRepo) {
  const [documents, projects, references, examples, userTemplates] = await Promise.all([
    localRepo.documents.list({ includeArchived: true }),
    localRepo.projects.list({ includeArchived: true }),
    localRepo.references.list(),
    localRepo.examples.list(),
    localRepo.userTemplates.list(),
  ]);
  return { documents, projects, references, examples, userTemplates };
}

export function remapForImport({ documents, projects, references = [], examples = [], userTemplates = [] }, makeId = uid) {
  const projectIds = new Map(projects.map((p) => [p.id, makeId('prj')]));
  const exampleIds = new Map(examples.map((e) => [e.id, makeId('ex')]));
  const templateIds = new Map(userTemplates.map((t) => [t.id, makeId('tpl')]));
  const mapProject = (id) => (id ? (projectIds.get(id) ?? null) : null);
  const mapType = (typeId) => {
    if (!typeId?.startsWith('user-')) return typeId;
    const next = templateIds.get(typeId.slice(5));
    return next ? `user-${next}` : typeId;
  };
  return {
    projects: projects.map((p) => ({ ...p, id: projectIds.get(p.id) })),
    examples: examples.map((e) => ({ ...e, id: exampleIds.get(e.id) })),
    userTemplates: userTemplates.map((t) => ({
      ...t,
      id: templateIds.get(t.id),
      provenance: t.provenance && {
        ...t.provenance,
        sources: (t.provenance.sources || []).map((src) => ({ ...src, exampleId: exampleIds.get(src.exampleId) ?? src.exampleId })),
      },
    })),
    references: references.map((r) => ({ ...r, id: makeId('ref'), projectId: mapProject(r.projectId) })),
    documents: documents.map((d) => ({ ...d, id: makeId('doc'), projectId: mapProject(d.projectId), typeId: mapType(d.typeId), templateId: mapType(d.templateId) })),
  };
}

/** Writes through the cloud adapter in dependency order (projects first). */
export async function importIntoAccount(local, cloudAdapter, onProgress) {
  const data = remapForImport(local);
  const order = [
    ['projects', data.projects],
    ['userTemplates', data.userTemplates],
    ['examples', data.examples],
    ['references', data.references],
    ['documents', data.documents],
  ];
  const total = order.reduce((n, [, list]) => n + list.length, 0);
  let done = 0;
  for (const [store, list] of order) {
    for (const rec of list) {
      await cloudAdapter.put(store, rec);
      onProgress?.(++done, total);
    }
  }
  return Object.fromEntries(order.map(([store, list]) => [store, list.length]));
}

const flagKey = (userId) => `quire:import-offered:${userId}`;
export const wasImportOffered = (userId) => {
  try {
    return localStorage.getItem(flagKey(userId)) !== null;
  } catch {
    return true;
  }
};
export const markImportOffered = (userId, outcome) => {
  try {
    localStorage.setItem(flagKey(userId), outcome);
  } catch {
    /* ignore */
  }
};
