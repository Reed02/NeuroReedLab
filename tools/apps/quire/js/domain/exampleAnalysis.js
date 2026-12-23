/**
 * Rule-based structural analysis of example documents (no AI).
 * - analyseExample: the sections of one example and how they line up with a template
 * - aggregateExamples: across several examples of one type, how often each
 *   section appears, how long it tends to be, and where it sits
 * Frequency is reported as evidence, never as a requirement: a section that
 * appears in every example is common, not mandatory.
 */
import { splitSections } from './documents.js';
import { countWords } from '../core/util.js';

const STOP = new Set(['and', 'the', 'of', 'for', 'to', 'a', 'an', 'in', 'on', 'your', 'my', 'our', 'with']);
export function normaliseTitle(t = '') {
  return t
    .toLowerCase()
    .replace(/^\s*(\d+(\.\d+)*|[ivxlc]+\.|[a-z]\))\s*/i, '') // leading numbering: "2.1", "IV.", "a)"
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .join(' ');
}

// Words match if equal or if they share a stem of 5+ letters ("method", "methods", "methodology").
const stem = (w) => w.replace(/(ologies|ology|ations|ation|ings|ing|ies|es|s)$/, '');
function wordsMatch(a, b) {
  if (a === b) return true;
  const sa = stem(a);
  const sb = stem(b);
  if (sa === sb && sa.length >= 3) return true;
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i >= 5;
}

export function titlesMatch(a, b) {
  const A = normaliseTitle(a).split(' ').filter(Boolean);
  const B = normaliseTitle(b).split(' ').filter(Boolean);
  if (!A.length || !B.length) return false;
  const matchedA = A.filter((w) => B.some((v) => wordsMatch(w, v))).length;
  const matchedB = B.filter((w) => A.some((v) => wordsMatch(w, v))).length;
  // Every word of the shorter title appears in the longer one, or overlap is at least half.
  if (matchedA === A.length || matchedB === B.length) return true;
  return (matchedA + matchedB) / (A.length + B.length) >= 0.5;
}

export function analyseExample(html, type) {
  const sections = splitSections(html).map((s, i) => ({ position: i, title: s.title.trim(), words: countWords(s.text) }));
  const totalWords = sections.reduce((n, s) => n + s.words, 0);
  const templateSections = type?.template?.sections || [];
  const used = new Set();
  const comparison = templateSections.map((ts) => {
    const match = sections.find((s) => !used.has(s.position) && titlesMatch(s.title, ts.title));
    if (match) used.add(match.position);
    return { section: ts, match: match || null };
  });
  const extra = sections.filter((s) => !used.has(s.position));
  return { sections, totalWords, comparison, extra, hasStructure: sections.length > 0 };
}

/**
 * @returns {{ total: number, rows: Array<{ title, count, share, avgWords, medianPosition, templateKey, templateRequired }> }}
 */
export function aggregateExamples(examples, type) {
  const templateSections = type?.template?.sections || [];
  const groups = []; // { title, templateKey, templateRequired, hits: [{ words, relPos }] }
  for (const ex of examples) {
    const a = analyseExample(ex.contentHtml || '', type);
    const n = Math.max(1, a.sections.length - 1);
    const seenInThis = new Set();
    for (const s of a.sections) {
      const ts = templateSections.find((t) => titlesMatch(s.title, t.title));
      let g = groups.find((x) => (ts ? x.templateKey === ts.key : !x.templateKey && titlesMatch(x.title, s.title)));
      if (!g) {
        g = { title: ts ? ts.title : s.title, templateKey: ts?.key ?? null, templateRequired: ts?.required ?? null, hits: [], examples: new Set() };
        groups.push(g);
      }
      if (seenInThis.has(g)) continue; // count each section once per example
      seenInThis.add(g);
      g.examples.add(ex.id);
      g.hits.push({ words: s.words, relPos: s.position / n });
    }
  }
  const total = examples.length;
  const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? s[Math.floor((s.length - 1) / 2)] : 0;
  };
  const rows = groups
    .map((g) => ({
      title: g.title,
      count: g.examples.size,
      share: total ? g.examples.size / total : 0,
      avgWords: Math.round(g.hits.reduce((n, x) => n + x.words, 0) / g.hits.length),
      medianPosition: median(g.hits.map((x) => x.relPos)),
      templateKey: g.templateKey,
      templateRequired: g.templateRequired,
    }))
    .sort((a, b) => a.medianPosition - b.medianPosition || b.count - a.count);
  return { total, rows };
}

/** Builds template sections from chosen aggregate rows (keeps template guidance where it exists). */
export function sectionsFromRows(rows, type, total) {
  const used = new Set();
  return rows.map((r) => {
    const base = type?.template?.sections.find((s) => s.key === r.templateKey);
    let key = (base?.key || normaliseTitle(r.title).replace(/\s+/g, '-') || 'section').slice(0, 40);
    for (let i = 2; used.has(key); i++) key = `${key}-${i}`;
    used.add(key);
    const evidence = `Appears in ${r.count} of ${total} example${total === 1 ? '' : 's'}${r.avgWords ? `, about ${r.avgWords} words` : ''}.`;
    return {
      key,
      title: r.title,
      required: !!r.required,
      guidance: base ? `${base.guidance} ${evidence}` : evidence,
      questions: base?.questions ?? [],
    };
  });
}
