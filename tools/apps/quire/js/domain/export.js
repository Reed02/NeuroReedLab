/**
 * Export to HTML, Markdown and plain text. Runs in the browser (uses DOMParser).
 * DOCX and PDF generation are later phases; PDF is available today via the
 * browser's print dialog using the print stylesheet.
 */
import { escapeHtml, htmlToText, slugify } from '../core/util.js';

/** Removes editor-only attributes so exported files are clean. */
export function cleanHtml(html) {
  return html.replace(/\s(data-ph|data-section|data-ref|data-bibliography|contenteditable|class)="[^"]*"/g, '').replace(/<p><br><\/p>/g, '');
}

export function toStandaloneHtml(doc) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(doc.title)}</title>
<style>
body{font-family:Georgia,'Times New Roman',serif;max-width:720px;margin:48px auto;padding:0 24px;line-height:1.6;color:#1b1b1b}
h1,h2,h3{font-family:system-ui,sans-serif;line-height:1.25}
table{border-collapse:collapse}td,th{border:1px solid #999;padding:6px 10px}
blockquote{border-left:3px solid #ccc;margin-left:0;padding-left:16px;color:#444}
</style>
</head>
<body>
<h1>${escapeHtml(doc.title)}</h1>
${cleanHtml(doc.contentHtml || '')}
</body>
</html>`;
}

function inlineMd(node) {
  let out = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) {
      out += n.textContent.replace(/\u00a0/g, ' ').replace(/([*_`\\])/g, '\\$1');
      continue;
    }
    if (n.nodeType !== 1) continue;
    const inner = inlineMd(n);
    switch (n.tagName) {
      case 'STRONG':
      case 'B':
        out += inner.trim() ? `**${inner}**` : inner;
        break;
      case 'EM':
      case 'I':
        out += inner.trim() ? `*${inner}*` : inner;
        break;
      case 'U':
        out += inner;
        break;
      case 'CODE':
        out += `\`${n.textContent}\``;
        break;
      case 'A':
        out += `[${inner}](${n.getAttribute('href') || ''})`;
        break;
      case 'BR':
        out += '  \n';
        break;
      default:
        out += inner;
    }
  }
  return out;
}

function blockMd(node, depth = 0) {
  const blocks = [];
  for (const n of node.childNodes) {
    if (n.nodeType === 3) {
      if (n.textContent.trim()) blocks.push(n.textContent.trim());
      continue;
    }
    if (n.nodeType !== 1) continue;
    const tag = n.tagName;
    if (/^H[1-6]$/.test(tag)) blocks.push(`${'#'.repeat(Number(tag[1]))} ${inlineMd(n).trim()}`);
    else if (tag === 'DIV') {
      const inner = blockMd(n, depth);
      if (inner) blocks.push(inner);
    } else if (tag === 'P') {
      const t = inlineMd(n).trim();
      if (t) blocks.push(t);
    } else if (tag === 'BLOCKQUOTE') blocks.push(blockMd(n).split('\n').map((l) => `> ${l}`).join('\n'));
    else if (tag === 'UL' || tag === 'OL') {
      const items = [...n.children].filter((c) => c.tagName === 'LI');
      blocks.push(items.map((li, i) => `${'  '.repeat(depth)}${tag === 'OL' ? `${i + 1}.` : '-'} ${inlineMd(li).trim()}`).join('\n'));
    } else if (tag === 'TABLE') {
      const rows = [...n.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => inlineMd(c).trim().replace(/\|/g, '\\|')));
      if (rows.length) {
        const width = Math.max(...rows.map((r) => r.length));
        const pad = (r) => [...r, ...Array(width - r.length).fill('')];
        blocks.push(
          [`| ${pad(rows[0]).join(' | ')} |`, `|${' --- |'.repeat(width)}`, ...rows.slice(1).map((r) => `| ${pad(r).join(' | ')} |`)].join('\n'),
        );
      }
    } else if (tag === 'HR') blocks.push('---');
    else {
      const t = inlineMd(n).trim();
      if (t) blocks.push(t);
    }
  }
  return blocks.join('\n\n');
}

export function toMarkdown(doc) {
  const parsed = new DOMParser().parseFromString(`<body>${cleanHtml(doc.contentHtml || '')}</body>`, 'text/html');
  return `# ${doc.title}\n\n${blockMd(parsed.body)}\n`;
}

export function toPlainText(doc) {
  return `${doc.title}\n\n${htmlToText(cleanHtml(doc.contentHtml || ''))}\n`;
}

export function download(filename, content, mime) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportDocument(doc, format) {
  const base = slugify(doc.title);
  if (format === 'html') return download(`${base}.html`, toStandaloneHtml(doc), 'text/html');
  if (format === 'md') return download(`${base}.md`, toMarkdown(doc), 'text/markdown');
  if (format === 'txt') return download(`${base}.txt`, toPlainText(doc), 'text/plain');
  throw new Error(`Unknown export format: ${format}`);
}
