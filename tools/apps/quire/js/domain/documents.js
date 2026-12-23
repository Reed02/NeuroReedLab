/**
 * Document domain logic that doesn't depend on the editor UI:
 * building initial content from a template, and checking section completeness.
 * Content is stored as HTML; each template section is an <h2 data-section="key">.
 */
import { escapeHtml, htmlToText } from '../core/util.js';

/** Initial HTML for a template: one heading + empty paragraph (with guidance placeholder) per section. */
export function buildTemplateHtml(type, { includeOptional = true } = {}) {
  const sections = (type?.template?.sections || []).filter((sec) => includeOptional || sec.required);
  return sections.map(sectionHtml).join('');
}

export function sectionHtml(sec) {
  return `<h2 data-section="${escapeHtml(sec.key)}">${escapeHtml(sec.title)}</h2><p data-ph="${escapeHtml(sec.guidance)}"><br></p>`;
}

/**
 * Splits HTML into sections by <h2>. Returns [{ key, title, text }] for each h2.
 * Works on strings with a regex so it runs without a DOM (Node tests, workers).
 */
export function splitSections(html = '') {
  const parts = [];
  const re = /<h2\b([^>]*)>([\s\S]*?)<\/h2>/gi;
  let m;
  const marks = [];
  while ((m = re.exec(html))) marks.push({ index: m.index, end: re.lastIndex, attrs: m[1], inner: m[2] });
  marks.forEach((mk, i) => {
    const body = html.slice(mk.end, marks[i + 1]?.index ?? html.length);
    const key = (mk.attrs.match(/data-section="([^"]*)"/) || [])[1] || null;
    parts.push({ key, title: htmlToText(mk.inner), text: htmlToText(body) });
  });
  return parts;
}

/**
 * Completeness against the template: which sections are present, missing, or empty.
 * Matches by section key first, then by heading title (so renamed keys still count).
 */
export function checkCompleteness(type, html) {
  const present = splitSections(html);
  const results = (type?.template?.sections || []).map((sec) => {
    const found = present.find((p) => p.key === sec.key) || present.find((p) => p.title.trim().toLowerCase() === sec.title.toLowerCase());
    const state = !found ? 'missing' : found.text.trim().length === 0 ? 'empty' : 'written';
    return { section: sec, state };
  });
  const required = results.filter((r) => r.section.required);
  return {
    results,
    requiredTotal: required.length,
    requiredWritten: required.filter((r) => r.state === 'written').length,
    incompleteRequired: required.filter((r) => r.state !== 'written'),
  };
}
