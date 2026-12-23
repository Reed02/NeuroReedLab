/**
 * HTML cleaning for anything that enters a document from outside: pasted
 * content and imported files. Keeps structure (headings, lists, tables,
 * emphasis, links), drops styles, classes, scripts and everything else.
 */
const ALLOWED = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'I', 'U', 'BLOCKQUOTE', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'BR', 'A', 'CODE', 'PRE', 'SUB', 'SUP', 'HR', 'CITE']);
const DROP_WITH_CONTENT = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'HEAD']);

export function sanitizeHtml(html, { normaliseHeadings = false } = {}) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 1) {
        if (DROP_WITH_CONTENT.has(child.tagName)) {
          child.remove();
          continue;
        }
        walk(child);
        if (!ALLOWED.has(child.tagName)) child.replaceWith(...child.childNodes);
        else {
          for (const a of [...child.attributes]) {
            const keep = (child.tagName === 'A' && a.name === 'href' && /^(https?:|mailto:)/i.test(a.value)) || (child.tagName === 'CITE' && a.name === 'data-ref');
            if (!keep) child.removeAttribute(a.name);
          }
        }
      } else if (child.nodeType === 8) child.remove();
    }
  };
  walk(doc.body);
  if (normaliseHeadings) {
    // Documents use h2 for sections and h3 below that; the title lives outside the body.
    for (const el of doc.body.querySelectorAll('h1')) el.replaceWith(Object.assign(doc.createElement('h2'), { innerHTML: el.innerHTML }));
    for (const el of doc.body.querySelectorAll('h4, h5, h6')) el.replaceWith(Object.assign(doc.createElement('h3'), { innerHTML: el.innerHTML }));
    // Drop empty paragraphs and headings that imports tend to produce.
    for (const el of doc.body.querySelectorAll('p, h2, h3')) if (!el.textContent.trim() && !el.querySelector('br')) el.remove();
  }
  return doc.body.innerHTML;
}

export function textToHtml(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => `<p>${para.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]).replace(/\n/g, '<br>')}</p>`)
    .join('');
}
