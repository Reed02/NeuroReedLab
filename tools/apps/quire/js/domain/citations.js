/**
 * Citation formatting for five styles. Pure functions (no DOM) so they're unit
 * tested. Output is HTML with <i> for italics; all field values are escaped.
 *
 * These follow each style's core rules for common source types (journal
 * article, book, chapter, conference paper, report, thesis, web page). Edge
 * cases (corporate authors, translated works, reprints) aren't covered yet.
 */
import { escapeHtml } from '../core/util.js';

export const STYLES = [
  { id: 'apa', name: 'APA 7', numeric: false, heading: 'References' },
  { id: 'mla', name: 'MLA 9', numeric: false, heading: 'Works Cited' },
  { id: 'chicago', name: 'Chicago (author-date)', numeric: false, heading: 'References' },
  { id: 'ieee', name: 'IEEE', numeric: true, heading: 'References' },
  { id: 'vancouver', name: 'Vancouver', numeric: true, heading: 'References' },
];
export const getStyle = (id) => STYLES.find((s) => s.id === id) || STYLES[0];

const e = (s) => escapeHtml(String(s ?? ''));
const it = (s) => (s ? `<i>${e(s)}</i>` : '');
const initials = (given = '', { dots = true, space = true } = {}) =>
  given
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + (dots ? '.' : ''))
    .join(space ? ' ' : '');
const stripEnd = (s = '') => s.trim().replace(/[.\s]+$/, '');
const endWith = (s, ch = '.') => (s && !/[.?!]$/.test(s.replace(/<[^>]+>/g, '').trim()) ? s + ch : s);
const doiUrl = (doi) => (doi ? `https://doi.org/${doi}` : '');
const pagesDash = (p = '') => p.replace(/\s*[-–—]\s*/, '–');
const sentenceTitle = (t = '') => stripEnd(t);
const yearOf = (r) => (r.year ? String(r.year) : 'n.d.');
const isPeriodical = (r) => ['article', 'preprint'].includes(r.type) || (!r.type && r.containerTitle);
const isBookLike = (r) => ['book', 'report', 'thesis'].includes(r.type);

// ---------- Author lists ----------
function apaAuthors(as) {
  const fmt = (a) => (a.given ? `${a.family}, ${initials(a.given)}` : a.family);
  if (!as.length) return '';
  if (as.length === 1) return fmt(as[0]);
  if (as.length <= 20) return `${as.slice(0, -1).map(fmt).join(', ')}, &amp; ${fmt(as.at(-1))}`;
  return `${as.slice(0, 19).map(fmt).join(', ')}, … ${fmt(as.at(-1))}`;
}
function mlaAuthors(as) {
  if (!as.length) return '';
  const first = as[0].given ? `${as[0].family}, ${as[0].given}` : as[0].family;
  if (as.length === 1) return first;
  if (as.length === 2) return `${first}, and ${[as[1].given, as[1].family].filter(Boolean).join(' ')}`;
  return `${first}, et al.`;
}
function chicagoAuthors(as) {
  if (!as.length) return '';
  const first = as[0].given ? `${as[0].family}, ${as[0].given}` : as[0].family;
  const rest = as.slice(1, as.length > 10 ? 7 : undefined).map((a) => [a.given, a.family].filter(Boolean).join(' '));
  if (as.length === 1) return first;
  if (as.length > 10) return `${first}, ${rest.join(', ')}, et al.`;
  return `${[first, ...rest.slice(0, -1)].join(', ')}, and ${rest.at(-1)}`;
}
function ieeeAuthors(as) {
  const fmt = (a) => [initials(a.given), a.family].filter(Boolean).join(' ');
  if (!as.length) return '';
  if (as.length > 6) return `${fmt(as[0])} <i>et al.</i>`;
  if (as.length === 1) return fmt(as[0]);
  if (as.length === 2) return `${fmt(as[0])} and ${fmt(as[1])}`;
  return `${as.slice(0, -1).map(fmt).join(', ')}, and ${fmt(as.at(-1))}`;
}
function vancouverAuthors(as) {
  const fmt = (a) => [a.family, initials(a.given, { dots: false, space: false })].filter(Boolean).join(' ');
  if (!as.length) return '';
  return as.length > 6 ? `${as.slice(0, 6).map(fmt).join(', ')}, et al` : as.map(fmt).join(', ');
}

// ---------- Bibliography entries ----------
const FORMATTERS = {
  apa(r) {
    const authors = (r.authors || []).map((a) => ({ ...a, family: e(a.family), given: e(a.given) }));
    const who = authors.length ? endWith(apaAuthors(authors)) : '';
    const date = `(${e(yearOf(r))}).`;
    const link = r.doi ? doiUrl(e(r.doi)) : r.url ? e(r.url) : '';
    let body;
    if (isPeriodical(r) && r.containerTitle) {
      const vol = r.volume ? `, ${it(r.volume)}` : '';
      const iss = r.issue ? `(${e(r.issue)})` : '';
      const pg = r.pages ? `, ${e(pagesDash(r.pages))}` : '';
      body = `${endWith(e(sentenceTitle(r.title)))} ${it(r.containerTitle)}${vol}${iss}${pg}.`;
    } else if (r.type === 'chapter' && r.containerTitle) {
      body = `${endWith(e(sentenceTitle(r.title)))} In ${it(r.containerTitle)}${r.pages ? ` (pp. ${e(pagesDash(r.pages))})` : ''}.${r.publisher ? ` ${endWith(e(r.publisher))}` : ''}`;
    } else if (r.type === 'conference' && r.containerTitle) {
      body = `${endWith(e(sentenceTitle(r.title)))} In ${it(r.containerTitle)}${r.pages ? ` (pp. ${e(pagesDash(r.pages))})` : ''}.${r.publisher ? ` ${endWith(e(r.publisher))}` : ''}`;
    } else if (r.type === 'web') {
      body = `${endWith(it(sentenceTitle(r.title)))}${r.containerTitle ? ` ${endWith(e(r.containerTitle))}` : ''}`;
    } else {
      body = `${endWith(it(sentenceTitle(r.title)))}${r.publisher ? ` ${endWith(e(r.publisher))}` : ''}`;
    }
    // With no author, APA moves the title to the author position.
    const entry = who ? `${who} ${date} ${body}` : `${body.replace(/\.$/, '')} ${date}`;
    return `${entry}${link ? ` ${link}` : ''}`.trim();
  },
  mla(r) {
    const who = r.authors?.length ? `${endWith(e(mlaAuthors(r.authors)))} ` : '';
    const container = r.containerTitle ? `${it(r.containerTitle)}, ` : '';
    const vol = r.volume ? `vol. ${e(r.volume)}, ` : '';
    const iss = r.issue ? `no. ${e(r.issue)}, ` : '';
    const pg = r.pages ? `, pp. ${e(pagesDash(r.pages))}` : '';
    const link = r.doi ? `, ${doiUrl(e(r.doi))}` : r.url ? `, ${e(r.url.replace(/^https?:\/\//, ''))}` : '';
    if (isBookLike(r) && !r.containerTitle) {
      return `${who}${endWith(it(stripEnd(r.title)))} ${r.publisher ? `${e(r.publisher)}, ` : ''}${e(r.year ?? 'n.d.')}${link}.`;
    }
    return `${who}“${endWith(e(stripEnd(r.title)))}” ${container}${vol}${iss}${e(r.year ?? 'n.d.')}${pg}${link}.`;
  },
  chicago(r) {
    const who = r.authors?.length ? `${endWith(e(chicagoAuthors(r.authors)))} ` : '';
    const year = `${e(yearOf(r))}. `;
    const link = r.doi ? ` ${doiUrl(e(r.doi))}.` : r.url ? ` ${e(r.url)}.` : '';
    if (isPeriodical(r) && r.containerTitle) {
      const vol = r.volume ? ` ${e(r.volume)}` : '';
      const iss = r.issue ? ` (${e(r.issue)})` : '';
      const pg = r.pages ? `: ${e(pagesDash(r.pages))}` : '';
      return `${who}${year}“${endWith(e(stripEnd(r.title)))}” ${it(r.containerTitle)}${vol}${iss}${pg}.${link}`;
    }
    if ((r.type === 'chapter' || r.type === 'conference') && r.containerTitle) {
      return `${who}${year}“${endWith(e(stripEnd(r.title)))}” In ${it(r.containerTitle)}${r.pages ? `, ${e(pagesDash(r.pages))}` : ''}.${r.publisher ? ` ${endWith(e(r.publisher))}` : ''}${link}`;
    }
    return `${who}${year}${endWith(it(stripEnd(r.title)))}${r.publisher ? ` ${endWith(e(r.publisher))}` : ''}${link}`;
  },
  ieee(r, n) {
    const who = r.authors?.length ? `${ieeeAuthors(r.authors.map((a) => ({ family: e(a.family), given: e(a.given) })))}, ` : '';
    const tail = [];
    if (r.volume) tail.push(`vol. ${e(r.volume)}`);
    if (r.issue) tail.push(`no. ${e(r.issue)}`);
    if (r.pages) tail.push(`pp. ${e(pagesDash(r.pages))}`);
    tail.push(e(r.year ?? 'n.d.'));
    const doi = r.doi ? `, doi: ${e(r.doi)}` : r.url ? `. [Online]. Available: ${e(r.url)}` : '';
    if (isBookLike(r) && !r.containerTitle) return `[${n}] ${who}${it(stripEnd(r.title))}.${r.publisher ? ` ${e(r.publisher)},` : ''} ${e(r.year ?? 'n.d.')}${doi}.`;
    const inWord = r.type === 'conference' || r.type === 'chapter' ? 'in ' : '';
    return `[${n}] ${who}“${e(stripEnd(r.title))},” ${inWord}${r.containerTitle ? `${it(r.containerTitle)}, ` : ''}${tail.join(', ')}${doi}.`;
  },
  vancouver(r, n) {
    const who = r.authors?.length ? `${e(vancouverAuthors(r.authors))}. ` : '';
    const doi = r.doi ? ` doi:${e(r.doi)}` : r.url ? ` Available from: ${e(r.url)}` : '';
    if (isPeriodical(r) && r.containerTitle) {
      const vol = r.volume ? `;${e(r.volume)}` : '';
      const iss = r.issue ? `(${e(r.issue)})` : '';
      const pg = r.pages ? `:${e(pagesDash(r.pages).replace('–', '-'))}` : '';
      return `${n}. ${who}${endWith(e(stripEnd(r.title)))} ${endWith(e(r.containerTitle))} ${e(r.year ?? '')}${vol}${iss}${pg}.${doi}`;
    }
    return `${n}. ${who}${endWith(e(stripEnd(r.title)))}${r.publisher ? ` ${e(r.publisher)};` : ''} ${e(r.year ?? '')}.${doi}`;
  },
};

export function formatEntry(ref, styleId, n = 1) {
  return FORMATTERS[getStyle(styleId).id](ref, n).replace(/\s+/g, ' ').replace(/\.\./g, '.').trim();
}

// ---------- In-text citations ----------
export function inText(ref, styleId, n) {
  const style = getStyle(styleId);
  if (!ref) return style.numeric ? '[?]' : '(missing reference)';
  if (style.id === 'ieee') return `[${n}]`;
  if (style.id === 'vancouver') return `(${n})`;
  const as = ref.authors || [];
  const fam = as.map((a) => a.family);
  const shortTitle = `“${stripEnd(ref.title).split(/\s+/).slice(0, 4).join(' ')}”`;
  if (style.id === 'mla') {
    const who = !fam.length ? shortTitle : fam.length === 1 ? fam[0] : fam.length === 2 ? `${fam[0]} and ${fam[1]}` : `${fam[0]} et al.`;
    return `(${who})`;
  }
  const amp = style.id === 'apa' ? '&' : 'and';
  const maxBeforeEtAl = style.id === 'apa' ? 2 : 3;
  let who;
  if (!fam.length) who = shortTitle;
  else if (fam.length === 1) who = fam[0];
  else if (fam.length <= maxBeforeEtAl) who = fam.length === 2 ? `${fam[0]} ${amp} ${fam[1]}` : `${fam[0]}, ${fam[1]}, and ${fam[2]}`;
  else who = `${fam[0]} et al.`;
  return style.id === 'apa' ? `(${who}, ${yearOf(ref)})` : `(${who} ${yearOf(ref)})`;
}

/**
 * Given the cited reference ids in document order, returns numbering and the
 * ordered bibliography entries for the style.
 */
export function buildBibliography(citedIds, refsById, styleId) {
  const style = getStyle(styleId);
  const unique = [...new Set(citedIds)].filter((id) => refsById.has(id));
  const numbers = new Map(unique.map((id, i) => [id, i + 1]));
  let ordered = unique.map((id) => refsById.get(id));
  if (!style.numeric) {
    const key = (r) => `${(r.authors?.[0]?.family || r.title || '').toLowerCase()} ${r.year ?? ''} ${(r.title || '').toLowerCase()}`;
    ordered = [...ordered].sort((a, b) => key(a).localeCompare(key(b)));
  }
  return {
    numbers,
    entries: ordered.map((r) => ({ id: r.id, html: formatEntry(r, style.id, numbers.get(r.id)) })),
    missing: [...new Set(citedIds)].filter((id) => !refsById.has(id)),
  };
}
