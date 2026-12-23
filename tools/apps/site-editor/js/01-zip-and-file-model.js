/* =====================================================================
   01 — Core: small utils, ZIP writer, path helpers, the in-memory file
   model (with undo history + unsaved-change tracking), cached parsing,
   and blob URLs for project assets.
   Everything here is plain data/logic — no DOM wiring.
   ===================================================================== */

/* ---------- Small utils ---------- */
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escapeAttrVal = escHtml;
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function rafThrottle(fn) { let queued = false; return () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; fn(); }); }; }
/* JSON that is safe to drop inside an inline <script> (no "</script>", no U+2028 surprises). */
const jsonForScript = obj => JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
/* String.replace() treats "$&", "$1" etc. in a replacement *string* specially — always pass a function. */
const replaceOnce = (text, pattern, replacement) => text.replace(pattern, () => replacement);

/* ---------- ZIP (store only, no compression) ---------- */
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 0xFF];
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
const strToBytes = str => new TextEncoder().encode(str);

function buildZip(entries) { // entries: [{ path, bytes: Uint8Array }]
  const u16 = v => [v & 0xFF, (v >>> 8) & 0xFF];
  const u32 = v => [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF];
  const UTF8_FLAG = 0x0800; // file names are UTF-8 (so non-ASCII names survive)
  const locals = [], centrals = [];
  let offset = 0;
  for (const { path, bytes } of entries) {
    const name = strToBytes(path), crc = crc32(bytes), size = bytes.length;
    const common = [...u16(UTF8_FLAG), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(size), ...u32(size), ...u16(name.length), ...u16(0)];
    locals.push(new Uint8Array([...u32(0x04034b50), ...u16(20), ...common]), name, bytes);
    centrals.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), name);
    offset += 30 + name.length + size;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(entries.length), ...u16(entries.length), ...u32(centralSize), ...u32(offset), ...u16(0)]);
  return new Blob([...locals, ...centrals, end], { type: 'application/zip' });
}

/* ---------- Data URLs ---------- */
function dataUrlToBytes(dataUrl) {
  const comma = dataUrl.indexOf(',');
  const meta = dataUrl.slice(0, comma), body = dataUrl.slice(comma + 1);
  if (!/;base64$/i.test(meta)) return strToBytes(decodeURIComponent(body));
  const bin = atob(body), arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}
const dataUrlMime = dataUrl => (dataUrl.match(/^data:([^;,]+)/) || [])[1] || 'application/octet-stream';

/* ---------- Paths ---------- */
const TEXT_EXT = ['html', 'htm', 'css', 'js', 'mjs', 'json', 'svg', 'txt', 'md', 'xml', 'csv', 'map'];
const MIME = {
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  ico: 'image/x-icon', bmp: 'image/bmp', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', pdf: 'application/pdf',
  txt: 'text/plain', md: 'text/markdown', xml: 'application/xml', csv: 'text/csv',
};
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'ico', 'bmp'];

const extOf = path => (path.match(/\.([a-zA-Z0-9]+)$/) || [, ''])[1].toLowerCase();
const dirOf = path => { const i = path.lastIndexOf('/'); return i === -1 ? '' : path.slice(0, i); };
const baseName = path => path.slice(path.lastIndexOf('/') + 1);
function kindOf(ext) {
  if (ext === 'html' || ext === 'htm') return 'html';
  if (ext === 'css') return 'css';
  if (ext === 'js' || ext === 'mjs') return 'js';
  if (IMAGE_EXT.includes(ext)) return 'image';
  return 'other';
}
/* Anything with a scheme (http:, mailto:, tel:, data:, blob:, javascript:…) or protocol-relative "//". */
const isExternalRef = ref => /^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('//');

/* Resolves a reference found in a file at `baseDir` to a project path, or null if it points
   outside the project. Strips ?query and #hash and decodes %20 etc. */
function resolvePath(baseDir, ref) {
  if (ref == null) return null;
  ref = String(ref).trim().split('#')[0].split('?')[0];
  if (!ref || isExternalRef(ref)) return null;
  try { ref = decodeURI(ref); } catch (e) { /* keep as-is */ }
  if (ref.startsWith('/')) { ref = ref.slice(1); baseDir = ''; }
  const out = [];
  for (const p of (baseDir ? baseDir.split('/') : []).concat(ref.split('/'))) {
    if (p === '.' || p === '') continue;
    if (p === '..') out.pop(); else out.push(p);
  }
  return out.join('/');
}
/* Like resolvePath, but also accepts "blog/" or "blog" for "blog/index.html". */
function resolveToFile(baseDir, ref) {
  const p = resolvePath(baseDir, ref);
  if (p == null) return null;
  if (files[p]) return p;
  for (const cand of [p + '/index.html', p + '/index.htm', p ? null : 'index.html']) if (cand && files[cand]) return cand;
  return p;
}
function relPath(fromDir, toPath) {
  const from = fromDir ? fromDir.split('/').filter(Boolean) : [];
  const to = toPath.split('/').filter(Boolean);
  const file = to.pop();
  let i = 0;
  while (i < from.length && i < to.length && from[i] === to[i]) i++;
  return '../'.repeat(from.length - i) + to.slice(i).concat([file]).join('/');
}
/* How many "../" a page needs to reach the project root — used for window.SITE_BASE so one
   shared nav.js resolves its links correctly from any folder depth. */
const folderDepth = dir => dir ? dir.split('/').filter(Boolean).length : 0;
const siteBaseFor = dir => '../'.repeat(folderDepth(dir));
function uniquePath(path) {
  if (!files[path]) return path;
  const m = path.match(/^(.*?)(\.[^./]+)?$/);
  for (let n = 2; ; n++) { const p = `${m[1]}-${n}${m[2] || ''}`; if (!files[p]) return p; }
}

/* ---------- App state ---------- */
// files: { 'relative/path.ext': { kind, text: string|null, dataUrl: string|null, dirty: bool, onDisk: bool } }
const files = {};
let currentPreviewPath = null; // HTML file rendered in the preview iframe
let openPath = null;           // file open in the editor
let openMode = 'visual';       // 'visual' | 'code'
let editMode = false;
let selected = null;           // selected element inside the preview
let clipboardHTML = null, clipboardLabel = '';
let directoryHandle = null;    // FileSystemDirectoryHandle when opened with save access
let projectName = 'untitled';
const deletedPaths = new Set(); // files deleted in the editor that still exist on disk

const isText = f => f && f.dataUrl == null;
const htmlPaths = () => Object.keys(files).filter(p => files[p].kind === 'html').sort();
const filesOfKind = (...kinds) => Object.keys(files).filter(p => kinds.includes(files[p].kind)).sort();

/* ---------- Change notifications (UI hooks subscribe in later files) ---------- */
const fileChangeListeners = [];
const onFileChange = fn => fileChangeListeners.push(fn);
function notifyFileChange(path) { fileChangeListeners.forEach(fn => { try { fn(path); } catch (e) { console.error(e); } }); }

/* A file is "dirty" when its content differs from what was last loaded/saved — so undoing
   back to the saved version clears the unsaved marker again. */
const contentOf = f => f.dataUrl != null ? f.dataUrl : (f.text || '');
function markDirty(path) {
  const f = files[path];
  if (!f) return;
  f.dirty = contentOf(f) !== f.saved;
  notifyFileChange(path);
}
function markSaved(path) { const f = files[path]; if (f) { f.saved = contentOf(f); f.dirty = false; } }
const unsavedCount = () => Object.values(files).filter(f => f.dirty).length + deletedPaths.size;

function putFile(path, rec, { dirty = true, onDisk = false } = {}) {
  files[path] = { kind: rec.kind || kindOf(extOf(path)), text: rec.text ?? null, dataUrl: rec.dataUrl ?? null, dirty, onDisk };
  files[path].saved = dirty ? undefined : contentOf(files[path]);
  deletedPaths.delete(path);
  notifyFileChange(path);
}
function removeFile(path) {
  if (!files[path]) return;
  if (files[path].onDisk) deletedPaths.add(path);
  delete files[path];
  delete undoStacks[path]; delete redoStacks[path];
  notifyFileChange(path);
}
function resetProject() {
  Object.keys(files).forEach(p => delete files[p]);
  Object.keys(undoStacks).forEach(p => delete undoStacks[p]);
  Object.keys(redoStacks).forEach(p => delete redoStacks[p]);
  Object.keys(pageLinkedAssets).forEach(p => delete pageLinkedAssets[p]);
  deletedPaths.clear();
  openPath = currentPreviewPath = null;
  selected = null;
}

/* ---------- Undo / redo (per file, full-text snapshots) ---------- */
const undoStacks = {}, redoStacks = {};
const HISTORY_LIMIT = 50;
const pendingHistory = {}; // path -> { baseline, timer } for coalesced edits (sliders, typing)

function pushUndo(path, prevText) {
  (undoStacks[path] = undoStacks[path] || []).push(prevText);
  if (undoStacks[path].length > HISTORY_LIMIT) undoStacks[path].shift();
  redoStacks[path] = [];
}
/* Ends any in-progress coalesced edit so it becomes its own undo step. */
function flushPendingHistory(path) {
  const p = pendingHistory[path];
  if (!p) return;
  clearTimeout(p.timer);
  delete pendingHistory[path];
  if (files[path] && p.baseline !== files[path].text) pushUndo(path, p.baseline);
  notifyFileChange(path);
}
/* One discrete change = one undo step. */
function setFileText(path, newText) {
  const f = files[path];
  if (!f || f.text === newText) return;
  flushPendingHistory(path);
  pushUndo(path, f.text);
  f.text = newText;
  markDirty(path);
}
/* Many rapid changes (dragging a slider, typing) collapse into one undo step. */
function commitTextDebounced(path, newText, delay = 700) {
  const f = files[path];
  if (!f || f.text === newText) return;
  if (!pendingHistory[path]) pendingHistory[path] = { baseline: f.text };
  f.text = newText;
  markDirty(path);
  clearTimeout(pendingHistory[path].timer);
  pendingHistory[path].timer = setTimeout(() => flushPendingHistory(path), delay);
}

/* Which CSS/JS files are *intentionally* linked to each page — lets an undo that restores an
   older snapshot (from before a file was linked) put the link back. See rehydrateLinks(). */
const pageLinkedAssets = {};
function recordLinkedAssets(pagePath, assetPaths) {
  pageLinkedAssets[pagePath] = pageLinkedAssets[pagePath] || new Set();
  assetPaths.forEach(p => pageLinkedAssets[pagePath].add(p));
}

/* ---------- Cached parsing (read-only!) ---------- */
// Re-parsing every page on every click got slow on bigger sites. These caches re-parse only
// when a file's text actually changes. Never mutate a document returned by readDoc().
const docCache = new Map(), memoCache = new Map();
function readDoc(path) {
  const f = files[path];
  if (!f) return null;
  const c = docCache.get(path);
  if (c && c.text === f.text) return c.doc;
  const doc = new DOMParser().parseFromString(f.text || '', 'text/html');
  docCache.set(path, { text: f.text, doc });
  return doc;
}
const parseHtml = text => new DOMParser().parseFromString(text || '', 'text/html'); // fresh, mutable
function memoByText(tag, path, fn) {
  const f = files[path], key = tag + '\0' + path, c = memoCache.get(key);
  if (c && c.text === f.text) return c.value;
  const value = fn(f.text || '');
  memoCache.set(key, { text: f.text, value });
  return value;
}
const serializeDoc = doc => '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;

/* Project CSS/JS files a page links to (via <link rel=stylesheet> / <script src>). */
function getLinkedProjectFiles(pagePath) {
  return memoByText('linked', pagePath, () => {
    const doc = readDoc(pagePath), base = dirOf(pagePath), out = new Set();
    doc.querySelectorAll('link[rel~="stylesheet"][href], script[src]').forEach(el => {
      const r = resolvePath(base, el.getAttribute('href') || el.getAttribute('src'));
      if (r && files[r]) out.add(r);
    });
    return out;
  });
}

/* ---------- Blob URLs for project files ---------- */
// The preview iframe can't read files from disk, so each project file is exposed as a blob: URL.
// blobToPath maps those URLs back to project paths so saving can write real relative paths.
const blobCache = new Map(); // cacheKey -> { content, url }
const blobToPath = new Map(); // url -> project path
function blobUrlFor(cacheKey, content, mime, path) {
  const c = blobCache.get(cacheKey);
  if (c && c.content === content) return c.url;
  if (c) setTimeout(() => URL.revokeObjectURL(c.url), 30000); // a preview that is still loading may need it
  const blob = typeof content === 'string' && content.startsWith('data:') && cacheKey.startsWith('raw:')
    ? new Blob([dataUrlToBytes(content)], { type: mime })
    : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  blobCache.set(cacheKey, { content, url });
  if (path) blobToPath.set(url, path);
  return url;
}
/* Blob URL for a file's raw bytes/text. */
function assetUrl(path) {
  const f = files[path];
  if (!f) return null;
  const mime = MIME[extOf(path)] || (f.dataUrl ? dataUrlMime(f.dataUrl) : 'text/plain');
  return blobUrlFor('raw:' + path, f.dataUrl != null ? f.dataUrl : (f.text || ''), mime, path);
}
/* Replaces any project blob: URLs in a string with paths relative to `baseDir`. */
function unmapBlobUrls(str, baseDir) {
  if (!str || str.indexOf('blob:') === -1) return str;
  return str.replace(/blob:[^\s"'()<>,]+/g, url => blobToPath.has(url) ? relPath(baseDir, blobToPath.get(url)) : url);
}
function fileToBytes(f) { return f.dataUrl != null ? dataUrlToBytes(f.dataUrl) : strToBytes(f.text || ''); }
