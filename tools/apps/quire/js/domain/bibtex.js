/** Minimal BibTeX import/export for common entry types. */
import { normaliseDoi } from '../research/sources.js';

const TYPE_IN = { article: 'article', book: 'book', inbook: 'chapter', incollection: 'chapter', inproceedings: 'conference', conference: 'conference', techreport: 'report', phdthesis: 'thesis', mastersthesis: 'thesis', misc: 'other', online: 'web', unpublished: 'other' };
const TYPE_OUT = { article: 'article', book: 'book', chapter: 'incollection', conference: 'inproceedings', report: 'techreport', thesis: 'phdthesis', web: 'misc', preprint: 'misc', dataset: 'misc', other: 'misc' };

/** Strips braces and common LaTeX accents/escapes from a field value. */
export function cleanLatex(s = '') {
  const accents = { "'": { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', O: 'Ó', c: 'ć' }, '`': { a: 'à', e: 'è', o: 'ò' }, '"': { a: 'ä', o: 'ö', u: 'ü', A: 'Ä', O: 'Ö', U: 'Ü' }, '^': { a: 'â', e: 'ê', o: 'ô' }, '~': { n: 'ñ', a: 'ã', o: 'õ' }, c: { c: 'ç' } };
  return s
    .replace(/\\([`'"^~c])\s*\{?\\?([A-Za-z])\}?/g, (m, acc, ch) => accents[acc]?.[ch] ?? ch)
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/\\_/g, '_')
    .replace(/--/g, '–')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function readValue(src, i) {
  // Returns [value, nextIndex] for {...}, "..." or bare token values.
  while (/\s/.test(src[i])) i++;
  if (src[i] === '{') {
    let depth = 0;
    let j = i;
    for (; j < src.length; j++) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}' && --depth === 0) break;
    }
    return [src.slice(i + 1, j), j + 1];
  }
  if (src[i] === '"') {
    let j = i + 1;
    let depth = 0;
    for (; j < src.length; j++) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}') depth--;
      else if (src[j] === '"' && depth === 0) break;
    }
    return [src.slice(i + 1, j), j + 1];
  }
  const m = src.slice(i).match(/^[^,}\s]+/);
  return [m ? m[0] : '', i + (m ? m[0].length : 0)];
}

export function parseAuthors(s = '') {
  return cleanLatex(s)
    .split(/\s+and\s+/i)
    .map((n) => n.trim())
    .filter(Boolean)
    .map((n) => {
      if (n.includes(',')) {
        const [family, given] = n.split(',', 2).map((x) => x.trim());
        return { family, given: given || '' };
      }
      const parts = n.split(/\s+/);
      return parts.length > 1 ? { family: parts.pop(), given: parts.join(' ') } : { family: n, given: '' };
    });
}

/** @returns {{ references: object[], skipped: number }} */
export function parseBibtex(src = '') {
  const references = [];
  let skipped = 0;
  const re = /@(\w+)\s*[({]\s*([^,\s]*)\s*,/g;
  let m;
  while ((m = re.exec(src))) {
    const kind = m[1].toLowerCase();
    if (['comment', 'preamble', 'string'].includes(kind)) continue;
    const fields = {};
    let i = re.lastIndex;
    while (i < src.length) {
      while (/[\s,]/.test(src[i])) i++;
      if (src[i] === '}' || src[i] === ')' || i >= src.length) break;
      const nm = src.slice(i).match(/^([A-Za-z][\w-]*)\s*=\s*/);
      if (!nm) break;
      i += nm[0].length;
      const [val, next] = readValue(src, i);
      fields[nm[1].toLowerCase()] = val;
      i = next;
    }
    re.lastIndex = i;
    if (!fields.title) {
      skipped++;
      continue;
    }
    const year = parseInt(fields.year, 10);
    references.push({
      type: TYPE_IN[kind] || 'other',
      title: cleanLatex(fields.title),
      authors: parseAuthors(fields.author || fields.editor || ''),
      year: Number.isFinite(year) ? year : null,
      containerTitle: cleanLatex(fields.journal || fields.booktitle || fields.journaltitle || ''),
      publisher: cleanLatex(fields.publisher || fields.institution || fields.school || ''),
      volume: cleanLatex(fields.volume || ''),
      issue: cleanLatex(fields.number || fields.issue || ''),
      pages: cleanLatex(fields.pages || ''),
      doi: normaliseDoi(fields.doi || ''),
      url: cleanLatex(fields.url || ''),
      abstract: cleanLatex(fields.abstract || ''),
      notes: cleanLatex(fields.note || ''),
      citationKey: m[2] || '',
    });
  }
  return { references, skipped };
}

const esc = (s = '') => String(s).replace(/[{}]/g, '').replace(/&/g, '\\&').replace(/%/g, '\\%');

export function toBibtex(refs) {
  const used = new Set();
  return refs
    .map((r) => {
      let key = r.citationKey || `${(r.authors?.[0]?.family || 'anon').replace(/[^A-Za-z]/g, '').toLowerCase()}${r.year || ''}`;
      let k = key;
      for (let n = 2; used.has(k); n++) k = `${key}${String.fromCharCode(96 + n)}`;
      used.add(k);
      const f = [
        ['author', (r.authors || []).map((a) => (a.given ? `${a.family}, ${a.given}` : a.family)).join(' and ')],
        ['title', r.title],
        [r.type === 'article' || r.type === 'preprint' ? 'journal' : 'booktitle', r.containerTitle],
        ['publisher', r.publisher],
        ['year', r.year],
        ['volume', r.volume],
        ['number', r.issue],
        ['pages', r.pages],
        ['doi', r.doi],
        ['url', r.url],
      ].filter(([, v]) => v !== undefined && v !== null && v !== '');
      return `@${TYPE_OUT[r.type] || 'misc'}{${k},\n${f.map(([n, v]) => `  ${n} = {${esc(v)}}`).join(',\n')}\n}`;
    })
    .join('\n\n');
}
