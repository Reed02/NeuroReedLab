/** Dialogs and actions shared by the References, Research and editor views. */
import { h } from '../core/dom.js';
import { formDialog, toast } from './shell.js';
import { lookupDoi, normaliseDoi, verifyReference, titleSimilarity, SourceError } from '../research/sources.js';

export const REF_TYPES = [
  ['article', 'Journal article'],
  ['book', 'Book'],
  ['chapter', 'Book chapter'],
  ['conference', 'Conference paper'],
  ['report', 'Report'],
  ['thesis', 'Thesis'],
  ['web', 'Web page'],
  ['preprint', 'Preprint'],
  ['dataset', 'Dataset'],
  ['other', 'Other'],
];

const authorsToText = (as = []) => as.map((a) => (a.given ? `${a.family}, ${a.given}` : a.family)).join('\n');
export function textToAuthors(text = '') {
  return text
    .split(/\n|;/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      if (l.includes(',')) {
        const [family, given] = l.split(',', 2).map((s) => s.trim());
        return { family, given: given || '' };
      }
      const parts = l.split(/\s+/);
      return parts.length > 1 ? { family: parts.pop(), given: parts.join(' ') } : { family: l, given: '' };
    });
}

/** Finds an existing reference that is the same work (same DOI, or near-identical title and year). */
export function findDuplicate(existing, rec) {
  const doi = normaliseDoi(rec.doi || '');
  return existing.find((r) => (doi && normaliseDoi(r.doi || '') === doi) || (r.year === rec.year && titleSimilarity(r.title, rec.title) > 0.92)) || null;
}

export async function editReference({ repo, ref = null, projectId = null }) {
  const projects = await repo.projects.list();
  const v = ref || { type: 'article', authors: [], projectId };
  const r = await formDialog({
    title: ref ? 'Edit reference' : 'Add reference',
    description: ref ? null : 'Tip: “Add by DOI” fills this in from Crossref and marks the reference as verified.',
    fields: [
      { name: 'type', label: 'Type', type: 'select', value: v.type || 'article', options: REF_TYPES.map(([value, label]) => ({ value, label })) },
      { name: 'title', label: 'Title', value: v.title || '', required: true },
      { name: 'authors', label: 'Authors (one per line: Family, Given)', type: 'textarea', rows: 3, value: authorsToText(v.authors) },
      { name: 'year', label: 'Year', value: v.year ?? '' },
      { name: 'containerTitle', label: 'Journal, book or site', value: v.containerTitle || '' },
      { name: 'volume', label: 'Volume', value: v.volume || '' },
      { name: 'issue', label: 'Issue', value: v.issue || '' },
      { name: 'pages', label: 'Pages', value: v.pages || '' },
      { name: 'publisher', label: 'Publisher', value: v.publisher || '' },
      { name: 'doi', label: 'DOI', value: v.doi || '' },
      { name: 'url', label: 'URL', value: v.url || '' },
      { name: 'projectId', label: 'Project', type: 'select', value: v.projectId || '', options: [{ value: '', label: 'No project' }, ...projects.map((p) => ({ value: p.id, label: p.name }))] },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 2, value: v.notes || '' },
      { name: 'tags', label: 'Tags (comma separated)', value: (v.tags || []).join(', ') },
    ],
    confirmLabel: ref ? 'Save' : 'Add reference',
  });
  if (!r) return null;
  const year = parseInt(r.year, 10);
  const fields = {
    type: r.type,
    title: r.title.trim(),
    authors: textToAuthors(r.authors),
    year: Number.isFinite(year) ? year : null,
    containerTitle: r.containerTitle.trim(),
    volume: r.volume.trim(),
    issue: r.issue.trim(),
    pages: r.pages.trim(),
    publisher: r.publisher.trim(),
    doi: normaliseDoi(r.doi),
    url: r.url.trim(),
    projectId: r.projectId || null,
    notes: r.notes,
    tags: [...new Set(r.tags.split(',').map((t) => t.trim()).filter(Boolean))],
  };
  // Editing identifying details invalidates a previous verification.
  const identityChanged = ref && (ref.title !== fields.title || normaliseDoi(ref.doi || '') !== fields.doi || ref.year !== fields.year);
  if (!ref || identityChanged) fields.verification = { status: 'unverified', source: null, checkedAt: null };
  const saved = ref ? await repo.references.update(ref.id, fields) : await repo.references.create(fields);
  toast(ref ? 'Reference saved' : 'Reference added', { kind: 'success' });
  return saved;
}

export async function addByDoi({ repo, projectId = null }) {
  const r = await formDialog({
    title: 'Add by DOI',
    description: 'Looks the DOI up in Crossref and fills in the details.',
    fields: [{ name: 'doi', label: 'DOI or doi.org link', required: true, placeholder: '10.1038/s41586-020-2649-2' }],
    confirmLabel: 'Look up',
  });
  if (!r) return null;
  try {
    toast('Looking up in Crossref…', { timeout: 1200 });
    const record = await lookupDoi(r.doi);
    return await saveFound({ repo, record, projectId });
  } catch (err) {
    toast(err instanceof SourceError ? err.message : `Lookup failed: ${err.message}`, { kind: 'error', timeout: 5000 });
    return null;
  }
}

/** Saves a retrieved record unless the same work is already in the library. */
export async function saveFound({ repo, record, projectId = null }) {
  const existing = await repo.references.list();
  const dup = findDuplicate(existing, record);
  if (dup) {
    toast('Already in your references.', { timeout: 2000 });
    return dup;
  }
  const saved = await repo.references.create({ ...record, projectId, tags: [] });
  toast(`Saved “${shorten(record.title)}”`, { kind: 'success' });
  return saved;
}

export async function verify({ repo, ref }) {
  try {
    toast('Checking with Crossref…', { timeout: 1200 });
    const outcome = await verifyReference(ref);
    const { record, ...verification } = outcome;
    const changes = { verification };
    if (outcome.status === 'verified' && record?.doi && !ref.doi) changes.doi = record.doi;
    await repo.references.update(ref.id, changes);
    toast(outcome.status === 'verified' ? 'Verified: this reference exists.' : outcome.detail, { kind: outcome.status === 'verified' ? 'success' : 'error', timeout: 5000 });
    return outcome;
  } catch (err) {
    toast(err.message, { kind: 'error', timeout: 5000 });
    return null;
  }
}

export function verificationBadge(ref) {
  const v = ref.verification || {};
  const label = { verified: `Verified · ${v.source}`, mismatch: 'DOI mismatch', not_found: 'Not found' }[v.status] || 'Unverified';
  return h('span', { class: ['badge', v.status === 'verified' ? 'badge-ok' : v.status === 'mismatch' || v.status === 'not_found' ? 'badge-warn' : 'badge-muted'], title: v.detail || (v.checkedAt ? `Checked ${new Date(v.checkedAt).toLocaleString()}` : 'Not checked against an external source yet') }, label);
}

const shorten = (s = '', n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
