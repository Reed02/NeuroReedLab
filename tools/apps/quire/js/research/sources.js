/**
 * Retrieval of real bibliographic records. Nothing here is generated: every
 * record comes from Crossref (DOI registry, no key needed) or OpenAlex (open
 * scholarly index, free personal API key). Records are mapped to Quire's
 * reference shape and stamped with where and when they were retrieved.
 */
const CROSSREF = 'https://api.crossref.org';
const OPENALEX = 'https://api.openalex.org';
const CROSSREF_FIELDS = 'DOI,title,author,editor,issued,container-title,type,abstract,is-referenced-by-count,URL,volume,issue,page,publisher';

export class SourceError extends Error {}

export function normaliseDoi(input = '') {
  const m = String(input).trim().match(/10\.\d{4,9}\/\S+/);
  return m ? m[0].replace(/[.,;]+$/, '').toLowerCase() : '';
}

const stripTags = (s = '') => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const CROSSREF_TYPES = {
  'journal-article': 'article',
  'proceedings-article': 'conference',
  'book-chapter': 'chapter',
  book: 'book',
  monograph: 'book',
  'edited-book': 'book',
  report: 'report',
  dissertation: 'thesis',
  'posted-content': 'preprint',
  dataset: 'dataset',
};

export function fromCrossref(item, now = new Date().toISOString()) {
  const year = item.issued?.['date-parts']?.[0]?.[0];
  return {
    type: CROSSREF_TYPES[item.type] || 'other',
    title: stripTags(item.title?.[0] || ''),
    authors: (item.author || []).map((a) => (a.family ? { family: a.family, given: a.given || '' } : { family: a.name || '', given: '' })).filter((a) => a.family),
    year: Number.isFinite(year) ? year : null,
    containerTitle: stripTags(item['container-title']?.[0] || ''),
    publisher: item.publisher || '',
    volume: item.volume || '',
    issue: item.issue || '',
    pages: item.page || '',
    doi: normaliseDoi(item.DOI || ''),
    url: item.URL || '',
    abstract: stripTags(item.abstract || ''),
    citedByCount: item['is-referenced-by-count'] ?? null,
    verification: { status: 'verified', source: 'Crossref', checkedAt: now },
  };
}

async function getJson(url, label) {
  let res;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch {
    throw new SourceError(`Couldn’t reach ${label}. Check your connection.`);
  }
  if (res.status === 404) return null;
  if (res.status === 401 || res.status === 403) throw new SourceError(`${label} refused the request (${res.status}). Check your API key in Settings.`);
  if (res.status === 429) throw new SourceError(`${label} rate limit reached. Try again in a little while.`);
  if (!res.ok) throw new SourceError(`${label} returned an error (${res.status}).`);
  return res.json();
}

export async function lookupDoi(doiInput) {
  const doi = normaliseDoi(doiInput);
  if (!doi) throw new SourceError('That doesn’t look like a DOI (they start with 10.).');
  const json = await getJson(`${CROSSREF}/works/${encodeURIComponent(doi)}`, 'Crossref');
  if (!json?.message) throw new SourceError(`No record found for DOI ${doi}.`);
  return fromCrossref(json.message);
}

export async function searchCrossref(query, { page = 0, rows = 20, fromYear } = {}) {
  const params = new URLSearchParams({ 'query.bibliographic': query, rows: String(rows), offset: String(page * rows), select: CROSSREF_FIELDS });
  if (fromYear) params.set('filter', `from-pub-date:${fromYear}`);
  const json = await getJson(`${CROSSREF}/works?${params}`, 'Crossref');
  const items = json?.message?.items || [];
  return { results: items.map((i) => fromCrossref(i)).filter((r) => r.title), total: json?.message?.['total-results'] ?? items.length, source: 'Crossref' };
}

// ---------- OpenAlex ----------
export function reconstructAbstract(inverted) {
  if (!inverted) return '';
  const words = [];
  for (const [word, positions] of Object.entries(inverted)) for (const p of positions) words[p] = word;
  return words.filter(Boolean).join(' ');
}

const OPENALEX_TYPES = { article: 'article', 'book-chapter': 'chapter', book: 'book', dissertation: 'thesis', preprint: 'preprint', report: 'report', dataset: 'dataset' };

export function fromOpenAlex(w, now = new Date().toISOString()) {
  const authors = (w.authorships || []).map((a) => {
    const name = (a.author?.display_name || '').trim();
    const parts = name.split(/\s+/);
    return parts.length > 1 ? { family: parts.pop(), given: parts.join(' ') } : { family: name, given: '' };
  }).filter((a) => a.family);
  const doi = normaliseDoi(w.doi || '');
  return {
    type: OPENALEX_TYPES[w.type] || 'other',
    title: w.display_name || w.title || '',
    authors,
    year: w.publication_year ?? null,
    containerTitle: w.primary_location?.source?.display_name || '',
    publisher: w.primary_location?.source?.host_organization_name || '',
    volume: w.biblio?.volume || '',
    issue: w.biblio?.issue || '',
    pages: w.biblio?.first_page ? `${w.biblio.first_page}${w.biblio.last_page && w.biblio.last_page !== w.biblio.first_page ? `-${w.biblio.last_page}` : ''}` : '',
    doi,
    url: doi ? `https://doi.org/${doi}` : w.primary_location?.landing_page_url || w.id || '',
    openAccessUrl: w.open_access?.oa_url || '',
    abstract: reconstructAbstract(w.abstract_inverted_index),
    citedByCount: w.cited_by_count ?? null,
    verification: { status: 'verified', source: 'OpenAlex', checkedAt: now },
  };
}

export async function searchOpenAlex(query, { page = 0, rows = 20, fromYear, openAccessOnly, apiKey }) {
  if (!apiKey) throw new SourceError('OpenAlex needs a free API key. Add it in Settings → Research.');
  const params = new URLSearchParams({ search: query, per_page: String(rows), page: String(page + 1), api_key: apiKey });
  const filters = [];
  if (fromYear) filters.push(`from_publication_date:${fromYear}-01-01`);
  if (openAccessOnly) filters.push('is_oa:true');
  if (filters.length) params.set('filter', filters.join(','));
  const json = await getJson(`${OPENALEX}/works?${params}`, 'OpenAlex');
  return { results: (json?.results || []).map((w) => fromOpenAlex(w)).filter((r) => r.title), total: json?.meta?.count ?? 0, source: 'OpenAlex' };
}

// ---------- Verification ----------
const tokens = (s) => new Set(String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((t) => t.length > 2));
export function titleSimilarity(a, b) {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

/**
 * Confirms a reference exists. With a DOI: the DOI must resolve in Crossref and
 * its title must match. Without: the best Crossref match for title + first
 * author must be a close title match. Returns the outcome and the record found.
 */
export async function verifyReference(ref) {
  const now = new Date().toISOString();
  if (ref.doi) {
    let found;
    try {
      found = await lookupDoi(ref.doi);
    } catch (err) {
      if (/No record found/.test(err.message)) return { status: 'not_found', source: 'Crossref', checkedAt: now, detail: `DOI ${normaliseDoi(ref.doi)} isn’t registered.` };
      throw err;
    }
    const sim = titleSimilarity(ref.title, found.title);
    return sim >= 0.6
      ? { status: 'verified', source: 'Crossref', checkedAt: now, detail: 'DOI resolves and the title matches.', record: found }
      : { status: 'mismatch', source: 'Crossref', checkedAt: now, detail: `The DOI belongs to “${found.title}”.`, record: found };
  }
  const q = [ref.title, ref.authors?.[0]?.family].filter(Boolean).join(' ');
  const { results } = await searchCrossref(q, { rows: 3 });
  const best = results.map((r) => ({ r, sim: titleSimilarity(ref.title, r.title) })).sort((a, b) => b.sim - a.sim)[0];
  if (best && best.sim >= 0.8) return { status: 'verified', source: 'Crossref', checkedAt: now, detail: `Matched a Crossref record${best.r.doi ? ` (DOI ${best.r.doi})` : ''}.`, record: best.r };
  return { status: 'not_found', source: 'Crossref', checkedAt: now, detail: 'No close match in Crossref. It may still exist (books, reports and web pages often aren’t indexed).' };
}
