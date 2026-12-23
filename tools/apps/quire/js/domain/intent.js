/**
 * Request interpretation — Phase 1 (local, rule-based).
 *
 * This is deliberately NOT presented as AI. It scores the user's request
 * against each document type's keyword lists and reports which words matched,
 * so the recommendation is explainable. Phase 2 replaces `interpretRequest`
 * with an AI workflow behind the same return shape; the UI won't change.
 */
import { DOCUMENT_TYPES } from '../data/documentTypes.js';

/** Broad request categories from the spec (§2.3). Only `create` has a workflow in Phase 1. */
const CATEGORY_PATTERNS = [
  { id: 'edit', label: 'Edit existing writing', re: /\b(edit|proofread|revise|rewrite|polish|fix (the )?(grammar|typos))\b/ },
  { id: 'transform', label: 'Transform an existing document', re: /\b(convert|turn (this|my|these)|transform|adapt (this|my))\b/ },
  { id: 'analyze', label: 'Analyze a document', re: /\b(analy[sz]e|critique|evaluate|assess) (this|my|the attached)\b/ },
  { id: 'research', label: 'Research a subject', re: /^(research|find (sources|papers|articles)|look up)\b/ },
];

export function normalize(text) {
  return ` ${String(text || '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

const has = (norm, term) => norm.includes(` ${term} `);

export function scoreType(norm, type) {
  const matched = [];
  let score = 0;
  const { phrases = [], strong = [], weak = [] } = type.keywords || {};
  for (const p of phrases) if (has(norm, p)) { score += 10; matched.push(p); }
  for (const w of strong) if (has(norm, w)) { score += 3; matched.push(w); }
  for (const w of weak) if (has(norm, w)) { score += 1; matched.push(w); }
  return { score, matched };
}

/** Pulls a likely subject out of “… about X” / “… on X”, for a suggested title. */
export function extractSubject(text) {
  const m = String(text || '').match(/\b(?:about|regarding|concerning|on the topic of|on)\s+(.+)$/i);
  if (!m) return '';
  let subject = m[1].trim().replace(/[.!?]+$/, '');
  subject = subject.replace(/^(how to|the|a|an)\s+/i, (x) => (x.toLowerCase().startsWith('how') ? x : ''));
  if (subject.length > 90) subject = subject.slice(0, 87).replace(/\s+\S*$/, '') + '…';
  return subject ? subject[0].toUpperCase() + subject.slice(1) : '';
}

export function suggestTitle(type, subject) {
  if (!type) return subject || 'Untitled document';
  return subject ? `${type.name}: ${subject}` : `Untitled ${type.name.toLowerCase()}`;
}

/**
 * @returns {{
 *   category: {id:string,label:string},
 *   candidates: Array<{type:object, score:number, matched:string[]}>,
 *   primary: object|null,
 *   confidence: 'high'|'medium'|'low'|'none',
 *   subject: string,
 *   suggestedTitle: string,
 *   method: 'keyword-rules'
 * }}
 */
export function interpretRequest(text) {
  const norm = normalize(text);
  const category = CATEGORY_PATTERNS.find((c) => c.re.test(norm.trim())) || { id: 'create', label: 'Create a new document' };

  const candidates = DOCUMENT_TYPES.map((type) => ({ type, ...scoreType(norm, type) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.type.name.localeCompare(b.type.name));

  const top = candidates[0];
  const second = candidates[1];
  let confidence = 'none';
  if (top) {
    const lead = top.score - (second?.score ?? 0);
    confidence = top.score >= 10 || (top.score >= 6 && lead >= 3) ? 'high' : top.score >= 3 && lead >= 1 ? 'medium' : 'low';
  }

  const subject = extractSubject(text);
  return {
    category,
    candidates: candidates.slice(0, 4),
    primary: top?.type ?? null,
    confidence,
    subject,
    suggestedTitle: suggestTitle(top?.type, subject),
    method: 'keyword-rules',
  };
}
