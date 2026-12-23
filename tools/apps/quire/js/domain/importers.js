/**
 * File import: DOCX, PDF, Markdown, plain text and HTML → clean document HTML.
 * Parsing libraries are pinned and loaded from a CDN only when needed.
 */
import { sanitizeHtml, textToHtml } from './sanitize.js';

export const LIBS = Object.freeze({
  mammoth: 'https://cdn.jsdelivr.net/npm/mammoth@1.13.0/mammoth.browser.min.js',
  pdf: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs',
  pdfWorker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs',
  marked: 'https://cdn.jsdelivr.net/npm/marked@18.4.0/lib/marked.esm.js',
});

export const ACCEPT = '.docx,.pdf,.md,.markdown,.txt,.html,.htm';
const MAX_BYTES = 25 * 1024 * 1024;

export function formatOf(name = '') {
  const ext = name.toLowerCase().split('.').pop();
  return { docx: 'docx', pdf: 'pdf', md: 'markdown', markdown: 'markdown', txt: 'text', html: 'html', htm: 'html' }[ext] || null;
}

const loadScript = (src) =>
  new Promise((resolve, reject) => {
    const s = Object.assign(document.createElement('script'), { src, async: true });
    s.onload = resolve;
    s.onerror = () => reject(new Error(`Couldn’t load ${src.split('/npm/')[1] || src}. Check your connection.`));
    document.head.append(s);
  });

async function docxToHtml(buffer, warnings) {
  if (!globalThis.mammoth) await loadScript(LIBS.mammoth);
  const result = await globalThis.mammoth.convertToHtml(
    { arrayBuffer: buffer },
    { styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh"] },
  );
  const notable = result.messages.filter((m) => m.type === 'warning' || m.type === 'error');
  if (notable.length) warnings.push(`Some Word formatting couldn’t be converted (${notable.length} item${notable.length === 1 ? '' : 's'}).`);
  return result.value;
}

/**
 * PDF → HTML. PDFs store positioned text, not structure, so this rebuilds
 * paragraphs from line spacing and treats short, larger-font lines as headings.
 */
async function pdfToHtml(buffer, warnings) {
  const pdfjs = await import(LIBS.pdf);
  pdfjs.GlobalWorkerOptions.workerSrc = LIBS.pdfWorker;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const lines = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    let current = null;
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = Math.round(item.transform[5]);
      const size = Math.abs(item.transform[3]) || item.height || 0;
      if (!current || Math.abs(current.y - y) > size * 0.5) {
        if (current) lines.push(current);
        current = { page: p, y, size, text: '' };
      }
      current.text += item.str;
      current.size = Math.max(current.size, size);
      if (item.hasEOL) {
        lines.push(current);
        current = null;
      }
    }
    if (current) lines.push(current);
  }
  const textLines = lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text);
  if (!textLines.length) {
    warnings.push('No text found. This PDF may be scanned images, which need OCR before import.');
    return '';
  }
  const sizes = textLines.map((l) => l.size).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] || 10;
  const blocks = [];
  let para = [];
  let prev = null;
  const flush = () => {
    if (para.length) blocks.push(`<p>${escape(para.join(' ').replace(/(\w)- (\w)/g, '$1$2'))}</p>`);
    para = [];
  };
  for (const l of textLines) {
    const isHeading = l.size >= body * 1.15 && l.text.length < 120 && !/[.,;:]$/.test(l.text);
    const gap = prev && prev.page === l.page ? prev.y - l.y : Infinity;
    if (isHeading) {
      flush();
      blocks.push(`<h2>${escape(l.text)}</h2>`);
    } else {
      if (gap > body * 1.8) flush();
      para.push(l.text);
    }
    prev = l;
  }
  flush();
  warnings.push('PDF layout is approximate: check headings, lists and tables after import.');
  return blocks.join('');
}

const escape = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

async function markdownToHtml(text) {
  const { marked } = await import(LIBS.marked);
  return marked.parse(text, { gfm: true, async: false });
}

/**
 * @returns {Promise<{ title: string, html: string, format: string, warnings: string[] }>}
 */
export async function importFile(file) {
  const format = formatOf(file.name);
  if (!format) throw new Error('Unsupported file type. Use .docx, .pdf, .md, .txt or .html.');
  if (file.size > MAX_BYTES) throw new Error('That file is over 25 MB.');
  const warnings = [];
  let raw;
  if (format === 'docx') raw = await docxToHtml(await file.arrayBuffer(), warnings);
  else if (format === 'pdf') raw = await pdfToHtml(await file.arrayBuffer(), warnings);
  else if (format === 'markdown') raw = await markdownToHtml(await file.text());
  else if (format === 'html') raw = await file.text();
  else raw = textToHtml(await file.text());

  const images = (raw.match(/<img\b/gi) || []).length;
  if (images) warnings.push(`${images} image${images === 1 ? ' was' : 's were'} left out (images aren’t supported in documents yet).`);

  // Use a leading <h1> (or the HTML <title>) as the document title.
  const parsed = new DOMParser().parseFromString(raw, 'text/html');
  let title = '';
  const h1 = parsed.body.querySelector('h1');
  if (h1 && h1 === firstElement(parsed.body)) {
    title = h1.textContent.trim();
    h1.remove();
  }
  if (!title && format === 'html') title = parsed.title?.trim() || '';
  if (!title) title = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

  const html = sanitizeHtml(parsed.body.innerHTML, { normaliseHeadings: true });
  if (!html.replace(/<[^>]+>/g, '').trim()) warnings.push('The file had no readable text.');
  return { title: title.slice(0, 200), html: html || '<p><br></p>', format, warnings };
}

function firstElement(body) {
  let n = body.firstElementChild;
  while (n && !n.textContent.trim()) n = n.nextElementSibling;
  return n;
}
