/* =====================================================================
   04 — The editor canvas: opening files, building the live preview,
   click-to-edit, undo/redo, and turning the edited page back into HTML.

   HOW SAVING A PAGE WORKS (read before changing syncHtmlFromFrame!)
   The preview runs the page's real scripts, so the live DOM contains things the page's
   own JS added at runtime (nav.js's <nav>, the definitions sidebar, "active" classes,
   fade-in styles…). None of that belongs in the saved file. So:
     1. buildPreview() tags every element from the source file with data-ed-id, swaps local
        file references for blob: URLs (remembering the originals), and injects a tiny
        tracker (previewRuntime) that watches every DOM change.
     2. Changes the *editor* makes are "claimed" (T.claim()) right as they happen. Every
        other change is treated as page-script output.
     3. serializeFrame() copies the live page, removes script-added nodes, puts back nodes
        and attribute/text values scripts removed or changed, restores the original
        src/href strings, and strips every data-ed-* / preview-only bit.
   ===================================================================== */
const frameLoadHooks = [];  // other files add per-document setup here (e.g. drag-positioning in 05)
let previewRewrites = new Map(); // data-ed-id -> { attrs: { name: { orig, now } }, text: { orig, now } }

/* ---------- Opening files ---------- */
function showPlaceholder() { show(placeholder, true, 'flex'); show(frame, false); }
function clearEditor() {
  curFileLabel.textContent = 'No file open';
  [tabVisual, tabCode, deleteFileBtn].forEach(b => b.disabled = true);
  show(visualPane, false); show(codePane, false); show(stage, true);
  clearSelection();
  showPlaceholder();
  updateToolbarState();
}

function openFile(path) {
  const f = files[path];
  if (!f) return;
  if (openPath && openPath !== path) flushPendingHistory(openPath);
  openPath = path;
  if (f.kind !== 'html') clearSelection();
  curFileLabel.textContent = path;
  deleteFileBtn.disabled = false;
  if (f.kind === 'html' && !pageLinkedAssets[path]) pageLinkedAssets[path] = new Set(getLinkedProjectFiles(path));
  renderTree(); updateToolbarState(); updateUndoRedoButtons(); updatePasteButtons();
  const binary = !isText(f);
  tabVisual.disabled = !['html', 'css', 'js', 'image'].includes(f.kind);
  tabCode.disabled = binary;
  setMode(f.kind === 'other' ? 'code' : 'visual');
}

function setMode(m) {
  const f = openPath ? files[openPath] : null;
  if (!f) return;
  if (m === 'code' && !isText(f)) m = 'visual';
  openMode = m;
  tabVisual.classList.toggle('active', m === 'visual');
  tabCode.classList.toggle('active', m === 'code');
  show(placeholder, false);
  const isHtml = f.kind === 'html';
  show(stage, m === 'visual' && isHtml);
  show(visualPane, m === 'visual' && !isHtml);
  show(codePane, m === 'code', 'flex');
  if (m === 'code') {
    codeTextarea.value = f.text || '';
    codePaneHint.textContent = `Editing ${openPath} directly. Changes apply live to the Visual tab.`;
  } else if (isHtml) buildPreview(openPath);
  else if (f.kind === 'css') renderCssVisual(openPath);
  else if (f.kind === 'js') renderJsVisual(openPath);
  else if (f.kind === 'image') {
    visualPane.innerHTML = `<div class="imageView"><img src="${assetUrl(openPath)}" alt=""><p class="hint">${escHtml(openPath)}${f.kind === 'image' && isText(f) ? ' — SVG: use the Code tab to edit its markup.' : ''}</p></div>`;
  } else {
    visualPane.innerHTML = `<p class="hint">"${escHtml(openPath)}" is a binary file and can't be edited here. It will still be saved/exported with the project.</p>`;
  }
}
tabVisual.addEventListener('click', () => !tabVisual.disabled && setMode('visual'));
tabCode.addEventListener('click', () => !tabCode.disabled && setMode('code'));

const rebuildPreviewSoon = debounce(() => currentPreviewPath && buildPreview(currentPreviewPath), 350);
codeTextarea.addEventListener('input', () => {
  const f = files[openPath];
  if (!f) return;
  commitTextDebounced(openPath, codeTextarea.value, 800);
  if ((f.kind === 'html' && openPath === currentPreviewPath) || f.kind === 'css' || f.kind === 'js') rebuildPreviewSoon();
});

/* ---------- Preview building ---------- */
/* Rewrites url(...) and @import inside CSS so they point at blob: URLs of project files. */
function rewriteCssUrls(text, cssDir, seen = new Set()) {
  const toUrl = ref => {
    const p = resolvePath(cssDir, ref);
    if (!p || !files[p]) return null;
    return files[p].kind === 'css' ? cssPreviewUrl(p, seen) : assetUrl(p);
  };
  return (text || '')
    .replace(/url\(\s*(['"]?)([^'")]+?)\1\s*\)/g, (m, q, ref) => { const u = toUrl(ref); return u ? `url("${u}")` : m; })
    .replace(/@import\s+(['"])([^'"]+)\1/g, (m, q, ref) => { const u = toUrl(ref); return u ? `@import "${u}"` : m; });
}
function cssPreviewUrl(path, seen = new Set()) {
  if (seen.has(path)) return assetUrl(path);
  seen.add(path);
  return blobUrlFor('css:' + path, rewriteCssUrls(files[path].text, dirOf(path), seen), 'text/css', path);
}
const rewriteSrcset = (value, baseDir) => value.split(',').map(part => {
  const [ref, ...desc] = part.trim().split(/\s+/);
  const p = resolvePath(baseDir, ref);
  return [p && files[p] ? assetUrl(p) : ref, ...desc].join(' ');
}).join(', ');

/* Called from inside the preview by the fetch()/XHR shim: maps a page-relative URL to a blob: URL. */
window.__edResolve = (url, pagePath) => {
  const p = typeof url === 'string' ? resolvePath(dirOf(pagePath || ''), url) : null;
  return p && files[p] ? assetUrl(p) : null;
};

/* Runs INSIDE the preview iframe (injected as source text, so it can't use editor variables). */
function previewRuntime() {
  const T = window.__edTrack = { added: new WeakSet(), removed: [], attrs: new Map(), texts: new Map(), ready: false };
  const ownAttr = n => n.startsWith('data-ed-') || n === 'draggable' || n === 'contenteditable';
  const inEditable = n => { const e = n && (n.nodeType === 1 ? n : n.parentElement); return !!(e && e.closest && e.closest('[contenteditable="true"]')); };
  const inAdded = n => { for (let x = n; x; x = x.parentNode) if (T.added.has(x)) return true; return false; };
  T.isGenerated = inAdded;
  /* Before the page finishes parsing, the HTML parser's own insertions show up as mutations
     too. Elements are easy (source elements carry data-ed-id). For text nodes: the parser only
     ever *appends* at the end of the document, so a text node inserted before an existing
     sibling, or into an element that already has content after it, came from a script. */
  const followingOf = n => { let x = n; while (x && !x.nextSibling) x = x.parentNode; return x ? x.nextSibling : null; };
  T.process = (records, byEditor) => {
    const addedIn = new Map();
    if (!T.ready) records.forEach((r, i) => r.addedNodes.forEach(n => addedIn.set(n, i)));
    const addedAfter = (n, i) => { for (let x = n; x; x = x.parentNode) if (addedIn.has(x)) return addedIn.get(x) > i; return false; };
    const textFromScript = (r, i) => T.ready || r.nextSibling !== null || (followingOf(r.target) && !addedAfter(followingOf(r.target), i));
    records.forEach((r, i) => {
      const editor = byEditor || inEditable(r.target);
      if (r.type === 'childList') {
        if (editor || inAdded(r.target)) return;
        r.addedNodes.forEach(n => {
          if (n.nodeType === 1 ? !n.hasAttribute('data-ed-id') : (n.nodeType === 3 && textFromScript(r, i))) T.added.add(n);
        });
        const gone = [...r.removedNodes].filter(n => !n.isConnected && !T.added.has(n) &&
          (n.nodeType === 1 ? n.hasAttribute('data-ed-id') : n.nodeType === 3));
        if (gone.length) T.removed.push({ nodes: gone, parent: r.target, prev: r.previousSibling, next: r.nextSibling });
      } else if (r.type === 'attributes') {
        if (ownAttr(r.attributeName)) return;
        const m = T.attrs.get(r.target);
        if (editor) { if (m) delete m[r.attributeName]; return; }
        if (inAdded(r.target)) return;
        if (!m) T.attrs.set(r.target, { [r.attributeName]: r.oldValue });
        else if (!(r.attributeName in m)) m[r.attributeName] = r.oldValue;
      } else if (r.type === 'characterData') {
        if (editor) { T.texts.delete(r.target); return; }
        // (the parser also appends to the text node it is filling — that one is always last in the document)
        const fromScript = T.ready || (followingOf(r.target) && !addedAfter(followingOf(r.target), i));
        if (fromScript && !inAdded(r.target) && !T.texts.has(r.target)) T.texts.set(r.target, r.oldValue);
      }
    });
  };
  T.obs = new MutationObserver(r => T.process(r, false));
  T.obs.observe(document, { subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true });
  T.claim = () => T.process(T.obs.takeRecords(), true);
  document.addEventListener('DOMContentLoaded', () => { T.process(T.obs.takeRecords(), false); T.ready = true; });
  // fetch()/XHR of project files (e.g. data/*.json) — the preview has no real folder to read from.
  const resolve = u => { try { return parent.__edResolve(String(u && u.url || u), window.__ED_PAGE__); } catch (e) { return null; } };
  const origFetch = window.fetch;
  window.fetch = function (input, init) { const b = resolve(input); return origFetch.call(this, b || input, init); };
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) { return origOpen.call(this, method, resolve(url) || url, ...rest); };
}

const PREVIEW_STYLE = `[data-ed-hover]{outline:1px dashed #2dd4bf!important;outline-offset:-1px}
[data-ed-sel]{outline:2px solid #2dd4bf!important;outline-offset:-2px}
[data-ed-sel][data-ed-gen]{outline-color:#f59e0b!important}`;

function buildPreview(path) {
  if (!path || !files[path] || files[path].kind !== 'html') { showPlaceholder(); return; }
  clearSelection();
  currentPreviewPath = path;
  const baseDir = dirOf(path);
  const doc = parseHtml(files[path].text);
  previewRewrites = new Map();
  let nextId = 0;
  const rewrite = (el, attr, value) => {
    const orig = el.getAttribute(attr);
    if (value == null || value === orig) return;
    el.setAttribute(attr, value);
    const r = previewRewrites.get(el.dataset.edId) || { attrs: {} };
    r.attrs[attr] = { orig, now: value };
    previewRewrites.set(el.dataset.edId, r);
  };
  const fileRef = ref => { const p = resolvePath(baseDir, ref); return p && files[p] ? p : null; };

  doc.querySelectorAll('*').forEach(el => {
    if (el.parentElement && el.parentElement.closest('noscript')) return; // raw text in a live page
    el.setAttribute('data-ed-id', String(nextId++));
    const tag = el.tagName;
    if (tag === 'NOSCRIPT') { previewRewrites.set(el.dataset.edId, { attrs: {}, html: el.innerHTML }); return; }
    if (tag === 'LINK' && el.hasAttribute('href')) {
      const p = fileRef(el.getAttribute('href'));
      if (p) rewrite(el, 'href', files[p].kind === 'css' ? cssPreviewUrl(p) : assetUrl(p));
    } else if (tag !== 'A' && tag !== 'AREA' && tag !== 'BASE' && tag !== 'IFRAME') {
      ['src', 'poster', 'data'].forEach(a => { if (el.hasAttribute(a)) { const p = fileRef(el.getAttribute(a)); if (p) rewrite(el, a, assetUrl(p)); } });
      if (el.hasAttribute('srcset')) rewrite(el, 'srcset', rewriteSrcset(el.getAttribute('srcset'), baseDir));
    }
    if (el.hasAttribute('style') && /url\(/i.test(el.getAttribute('style'))) rewrite(el, 'style', rewriteCssUrls(el.getAttribute('style'), baseDir));
    if (tag === 'STYLE') {
      const orig = el.textContent, now = rewriteCssUrls(orig, baseDir);
      if (now !== orig) {
        el.textContent = now;
        const r = previewRewrites.get(el.dataset.edId) || { attrs: {} };
        r.text = { orig, now };
        previewRewrites.set(el.dataset.edId, r);
      }
    }
  });

  // Editor-only additions (stripped again on save): outline styles, the change tracker,
  // and the current definitions (definitions.js can't fetch() them inside the preview).
  const style = doc.createElement('style');
  style.setAttribute('data-editor-preview-only', '');
  style.textContent = PREVIEW_STYLE;
  const runtime = doc.createElement('script');
  runtime.setAttribute('data-editor-preview-only', '');
  let defs = '{}';
  if (files[DEFS_PATH]) { try { defs = jsonForScript(JSON.parse(files[DEFS_PATH].text || '{}')); } catch (e) { /* keep {} */ } }
  runtime.textContent = `window.__ED_PAGE__ = ${jsonForScript(path)}; window.__EDITOR_DEFINITIONS__ = ${defs};\n(${previewRuntime})();`;
  doc.head.prepend(style, runtime);

  frame.srcdoc = serializeDoc(doc);
  show(placeholder, false);
  if (openPath === path && openMode === 'visual') show(frame, true);
  editToggle.disabled = false;
}

frame.addEventListener('load', () => {
  if (!frame.contentDocument || !frame.contentWindow.__edTrack) return;
  setupFrameEditing();
  frameLoadHooks.forEach(fn => fn(frame.contentDocument));
});

/* ---------- Turning the live preview back into source HTML ---------- */
const URL_ATTRS = ['src', 'href', 'srcset', 'poster', 'data', 'style'];
const tracker = () => frame.contentWindow && frame.contentWindow.__edTrack;
/* Marks DOM changes made so far as the editor's (call right after the editor mutates the page). */
function claimEditorChanges() { const T = tracker(); if (T) T.claim(); }
const isScriptGenerated = el => { const T = tracker(); return !!(T && el && T.isGenerated(el)); };

/* Temporarily set an attribute (draggable, contenteditable) while remembering the page's own value. */
function setEditorAttr(el, name, value) {
  if (!el.hasAttribute('data-ed-o-' + name)) el.setAttribute('data-ed-o-' + name, JSON.stringify(el.getAttribute(name)));
  el.setAttribute(name, value);
}
function restoreEditorAttr(el, name) {
  const o = el.getAttribute('data-ed-o-' + name);
  if (o == null) return;
  const v = JSON.parse(o);
  v == null ? el.removeAttribute(name) : el.setAttribute(name, v);
  el.removeAttribute('data-ed-o-' + name);
}
/* Removes editor markers from a node copied out of the preview (Duplicate, Copy/Paste). */
function cleanEditorAttrs(root, keepIds) {
  [root, ...root.querySelectorAll('*')].forEach(el => {
    [...el.attributes].forEach(a => {
      if (a.name.startsWith('data-ed-o-')) restoreEditorAttr(el, a.name.slice(10));
      else if (a.name.startsWith('data-ed-') && !(keepIds && a.name === 'data-ed-id')) el.removeAttribute(a.name);
    });
  });
  return root;
}

function serializeFrame() {
  const fdoc = frame.contentDocument, T = tracker();
  if (T) T.claim();
  // Copy into an inert document so restoring original src values doesn't trigger image loads.
  const live = fdoc.documentElement, clone = document.implementation.createHTMLDocument('').importNode(live, true);
  const map = new Map(), drop = [];
  (function walk(a, b) {
    map.set(a, b);
    if (T && T.added.has(a)) { drop.push(b); return; }
    for (let x = a.firstChild, y = b.firstChild; x && y; x = x.nextSibling, y = y.nextSibling) walk(x, y);
  })(live, clone);

  if (T) {
    // Put back nodes a page script removed (e.g. nav.js swapping <div id="navbar"> for a <nav>)…
    T.removed.forEach(({ nodes, parent, prev, next }) => {
      const left = nodes.filter(n => !n.isConnected), cp = map.get(parent);
      if (!left.length || !cp || !parent.isConnected) return;
      let ref = null;
      if (next && next.parentNode === parent && map.get(next)) ref = map.get(next);
      else if (prev && prev.parentNode === parent && map.get(prev)) ref = map.get(prev).nextSibling;
      left.forEach(n => cp.insertBefore(n.cloneNode(true), ref));
    });
    // …and attribute/text values scripts changed.
    T.attrs.forEach((m, el) => {
      const c = map.get(el);
      if (c) Object.entries(m).forEach(([n, v]) => v == null ? c.removeAttribute(n) : c.setAttribute(n, v));
    });
    T.texts.forEach((v, node) => { const c = map.get(node); if (c) c.data = v; });
  }
  drop.forEach(n => n.remove()); // nodes page scripts added

  clone.querySelectorAll('[data-editor-preview-only]').forEach(n => n.remove());
  const base = dirOf(currentPreviewPath);
  [clone, ...clone.querySelectorAll('*')].forEach(el => {
    [...el.attributes].forEach(a => { if (a.name.startsWith('data-ed-o-')) restoreEditorAttr(el, a.name.slice(10)); });
    const r = previewRewrites.get(el.getAttribute('data-ed-id'));
    if (r) {
      Object.entries(r.attrs).forEach(([n, { orig, now }]) => { if (el.getAttribute(n) === now) orig == null ? el.removeAttribute(n) : el.setAttribute(n, orig); });
      if (r.text && el.textContent === r.text.now) el.textContent = r.text.orig;
      if (r.html != null) el.innerHTML = r.html; // <noscript> is plain text while scripts run
    }
    URL_ATTRS.forEach(n => { const v = el.getAttribute(n); if (v && v.includes('blob:')) el.setAttribute(n, unmapBlobUrls(v, base)); });
    if (el.tagName === 'STYLE' && el.textContent.includes('blob:')) el.textContent = unmapBlobUrls(el.textContent, base);
    [...el.attributes].forEach(a => { if (a.name.startsWith('data-ed-')) el.removeAttribute(a.name); });
  });
  return '<!DOCTYPE html>\n' + clone.outerHTML;
}

/* Saves the edited preview back into the page's source text. `coalesce` merges rapid
   changes (slider drags) into a single undo step. */
function syncHtmlFromFrame({ coalesce = false } = {}) {
  if (!currentPreviewPath || !frame.contentDocument || !tracker()) return;
  const html = serializeFrame();
  coalesce ? commitTextDebounced(currentPreviewPath, html, 700) : setFileText(currentPreviewPath, html);
  if (openPath === currentPreviewPath && openMode === 'code') codeTextarea.value = files[currentPreviewPath].text;
}
/* For high-frequency edits: claims the change now, serializes at most once per frame. */
const syncSoon = (() => {
  let queued = null;
  return () => {
    claimEditorChanges();
    if (queued) return;
    queued = frame.contentDocument;
    requestAnimationFrame(() => {
      const doc = queued; queued = null;
      if (doc === frame.contentDocument) syncHtmlFromFrame({ coalesce: true });
    });
  };
})();

/* ---------- Responsive preview width ---------- */
[[widthDesktopBtn, null], [widthTabletBtn, 768], [widthMobileBtn, 375]].forEach(([btn, px]) => btn.addEventListener('click', () => {
  frameWrap.style.width = px ? px + 'px' : '100%';
  [widthDesktopBtn, widthTabletBtn, widthMobileBtn].forEach(b => b.classList.toggle('toggled', b === btn));
}));

/* ---------- Undo / Redo ---------- */
function updateUndoRedoButtons() {
  undoBtn.disabled = !openPath || !((undoStacks[openPath] || []).length || pendingHistory[openPath]);
  redoBtn.disabled = !openPath || !(redoStacks[openPath] || []).length;
}
onFileChange(rafThrottle(updateUndoRedoButtons));

function refreshAfterHistoryChange(path) {
  const f = files[path];
  if (openPath === path) {
    if (openMode === 'code') codeTextarea.value = f.text;
    else if (f.kind === 'css') renderCssVisual(path);
    else if (f.kind === 'js') renderJsVisual(path);
  }
  if (f.kind === 'html' && (path === currentPreviewPath || (openPath === path && openMode === 'visual'))) buildPreview(path);
  else if ((f.kind === 'css' || f.kind === 'js') && currentPreviewPath) buildPreview(currentPreviewPath);
  updateUndoRedoButtons();
}
function stepHistory(from, to, verb) {
  const path = openPath;
  if (!path) return;
  flushPendingHistory(path);
  const stack = from[path];
  if (!stack || !stack.length) return;
  (to[path] = to[path] || []).push(files[path].text);
  files[path].text = stack.pop();
  if (files[path].kind === 'html') rehydrateLinks(path);
  markDirty(path);
  refreshAfterHistoryChange(path);
  setStatus(verb + ' ' + path);
}
const doUndo = () => stepHistory(undoStacks, redoStacks, 'Undid last change to');
const doRedo = () => stepHistory(redoStacks, undoStacks, 'Redid change to');
undoBtn.addEventListener('click', doUndo);
redoBtn.addEventListener('click', doRedo);

/* Shortcuts work whether focus is in the editor UI or inside the preview. */
function handleShortcut(e) {
  if (!(e.ctrlKey || e.metaKey)) return;
  const key = e.key.toLowerCase();
  if (key === 's') { e.preventDefault(); saveShortcut(); return; }
  const t = e.target;
  const typing = t && (/^(TEXTAREA|INPUT|SELECT)$/.test(t.tagName) || t.isContentEditable);
  if (typing) return; // keep native undo while typing
  if (key === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
  else if (key === 'y') { e.preventDefault(); doRedo(); }
}
document.addEventListener('keydown', handleShortcut);

/* Undo restores whole-text snapshots; if a snapshot predates a CSS/JS file being linked, put
   that link back (the link list is tracked separately in pageLinkedAssets). */
function rehydrateLinks(path) {
  const f = files[path], baseDir = dirOf(path);
  const doc = parseHtml(f.text);
  const present = new Set([...doc.querySelectorAll('link[rel~="stylesheet"][href], script[src]')]
    .map(el => resolvePath(baseDir, el.getAttribute('href') || el.getAttribute('src'))).filter(Boolean));
  let changed = false;
  (pageLinkedAssets[path] || new Set()).forEach(asset => {
    const af = files[asset];
    if (!af || present.has(asset)) return;
    if (af.kind === 'css') { const l = doc.createElement('link'); l.rel = 'stylesheet'; l.setAttribute('href', relPath(baseDir, asset)); doc.head.appendChild(l); changed = true; }
    if (af.kind === 'js') { const s = doc.createElement('script'); s.setAttribute('src', relPath(baseDir, asset)); doc.body.appendChild(s); changed = true; }
  });
  if (changed) f.text = serializeDoc(doc);
}

/* ---------- Edit mode & canvas events ---------- */
editToggle.addEventListener('click', () => {
  if (!editMode && !guard(hasHtmlOpen(), 'No HTML page open', 'Click an HTML file in the file tree to preview it, then switch to Edit Mode to change it.')) return;
  editMode = !editMode;
  editToggle.textContent = editMode ? '✏️ Edit Mode: On' : '🔗 Browse Mode';
  editToggle.classList.toggle('btn-primary', editMode);
  editToggle.title = editMode ? 'Click elements to select and edit them. Drag a selected element to reorder it.' : 'Click links to move between pages. Switch to Edit Mode to change elements.';
  if (!editMode) {
    clearSelection();
    const fdoc = frame.contentDocument;
    if (fdoc) fdoc.querySelectorAll('[data-ed-hover]').forEach(n => n.removeAttribute('data-ed-hover'));
  }
});

let dragSrc = null;
function setupFrameEditing() {
  const fdoc = frame.contentDocument, fwin = frame.contentWindow;
  if (!fdoc || fdoc.__editorBound) return;
  fdoc.__editorBound = true;

  // Browse mode: links move between project pages inside the preview.
  fdoc.addEventListener('click', e => {
    if (editMode) return;
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (!href || href.startsWith('#') || /^javascript:/i.test(href)) return;
    e.preventDefault();
    if (isExternalRef(href)) { window.open(href, '_blank', 'noopener'); return; }
    const target = resolveToFile(dirOf(currentPreviewPath || ''), href);
    if (target && files[target]) openFile(target);
    else setStatus(`Page "${href}" isn't in the loaded files — open the whole project folder to follow it.`);
  });

  fdoc.addEventListener('click', e => {
    if (!editMode) return;
    if (e.target.closest && e.target.closest('[contenteditable="true"]')) return; // let the caret move while typing
    e.preventDefault(); e.stopPropagation();
    const termEl = e.target.closest && e.target.closest('.def-term');
    if (termEl && termEl.getAttribute('data-def')) { openDefPanelForEdit(termEl, termEl.getAttribute('data-def')); return; }
    selectElement(e.target);
  }, true);
  fdoc.addEventListener('contextmenu', e => {
    if (!editMode) return;
    e.preventDefault(); e.stopPropagation();
    openDefContextMenu(e.clientX, e.clientY, e.target);
  }, true);
  fdoc.addEventListener('mouseover', e => { if (editMode && e.target.nodeType === 1 && !e.target.closest('.def-term')) e.target.setAttribute('data-ed-hover', ''); });
  fdoc.addEventListener('mouseout', e => { if (e.target.nodeType === 1) e.target.removeAttribute('data-ed-hover'); });

  // Drag a selected element onto another to reorder.
  fdoc.addEventListener('dragstart', e => { if (editMode && e.target === selected) { dragSrc = selected; e.dataTransfer.effectAllowed = 'move'; } });
  fdoc.addEventListener('dragover', e => { if (editMode && dragSrc) e.preventDefault(); });
  fdoc.addEventListener('drop', e => {
    if (!editMode || !dragSrc) return;
    e.preventDefault();
    const target = e.target.nodeType === 1 ? e.target : e.target.parentElement;
    const src = dragSrc; dragSrc = null;
    if (!target || target === src || src.contains(target) || !target.parentElement || target === fdoc.body) return;
    const rect = target.getBoundingClientRect();
    const before = target.parentElement === src.parentElement ? (e.clientY - rect.top) < rect.height / 2 : true;
    target.parentElement.insertBefore(src, before ? target : target.nextSibling);
    syncHtmlFromFrame();
    positionToolbar();
  });
  fdoc.addEventListener('dragend', () => { dragSrc = null; });
  fdoc.addEventListener('keydown', handleShortcut);
  fwin.addEventListener('scroll', positionToolbar, { passive: true });
}

/* ---------- Selection & floating toolbar ---------- */
const VOID_TAGS = ['IMG', 'INPUT', 'BR', 'HR', 'VIDEO', 'AUDIO', 'IFRAME', 'CANVAS', 'SVG', 'EMBED', 'OBJECT', 'SELECT', 'TEXTAREA'];
function describeEl(el) {
  let s = '<' + el.tagName.toLowerCase();
  if (el.id) s += ' id="' + el.id + '"';
  const cls = el.getAttribute('class');
  if (cls) s += ' class="' + cls + '"';
  return s + '>';
}
function setInsertButtonsEnabled(on) {
  [ui.insertTextBtn, ui.insertImageBtn, ui.insertLinkBtn, ui.insertBulletListBtn, ui.insertNumberListBtn].forEach(b => b.disabled = !on);
}
function clearSelection() {
  if (selected) {
    selected.removeAttribute('data-ed-sel'); selected.removeAttribute('data-ed-gen');
    restoreEditorAttr(selected, 'draggable');
  }
  selected = null;
  show(floatToolbar, false);
  if (styleControls) show(styleControls, false);
  selInfo.textContent = 'Nothing selected — turn on Edit Mode and click an element';
  show(selNote, false);
  setInsertButtonsEnabled(false);
  if (typeof updatePasteButtons === 'function') updatePasteButtons();
}
function selectElement(el) {
  if (!el || el.nodeType !== 1 || el.tagName === 'HTML' || el.tagName === 'HEAD') return;
  clearSelection();
  selected = el;
  el.setAttribute('data-ed-sel', '');
  const generated = isScriptGenerated(el);
  if (generated) el.setAttribute('data-ed-gen', '');
  if (el.tagName !== 'BODY') setEditorAttr(el, 'draggable', 'true');
  claimEditorChanges();
  selInfo.textContent = describeEl(el);
  selNote.textContent = generated ? 'This part of the page is created by a script (for example nav.js), so changes to it here won\'t be saved. Edit the script — or use 🧭 Navigation for navbars.' : '';
  show(selNote, generated);
  setInsertButtonsEnabled(el.tagName !== 'BODY');
  updatePasteButtons();
  showToolbar(el);
  populateStylePanel(el);
}

function showToolbar(el) {
  floatToolbar.innerHTML = '';
  const btn = (label, fn, danger) => {
    const b = document.createElement('button');
    b.textContent = label;
    if (danger) b.classList.add('danger');
    b.onclick = ev => { ev.stopPropagation(); fn(); };
    floatToolbar.appendChild(b);
  };
  const isBody = el.tagName === 'BODY';
  if (!VOID_TAGS.includes(el.tagName)) btn('Edit text', () => editTextOf(el));
  if (el.tagName === 'A') btn('Edit link', async () => {
    const url = await pickLink(el.getAttribute('href') || '');
    if (url !== null) { el.setAttribute('href', url); syncHtmlFromFrame(); }
  });
  if (el.tagName === 'IMG') btn('Replace image', () => replaceImage(el));
  if (el.parentElement && !isBody && el.parentElement.tagName !== 'HTML') btn('⬑ Parent', () => selectElement(el.parentElement));
  if (!isBody) {
    btn('Copy', () => copyElement(el));
    btn('Move up', () => { if (el.previousElementSibling) { el.parentElement.insertBefore(el, el.previousElementSibling); syncHtmlFromFrame(); } positionToolbar(); });
    btn('Move down', () => { if (el.nextElementSibling) { el.parentElement.insertBefore(el.nextElementSibling, el); syncHtmlFromFrame(); } positionToolbar(); });
    btn('Duplicate', () => { el.parentElement.insertBefore(cleanEditorAttrs(el.cloneNode(true), true), el.nextSibling); syncHtmlFromFrame(); });
    btn('Delete', () => { const gone = el; clearSelection(); gone.remove(); syncHtmlFromFrame(); }, true);
  }
  show(floatToolbar, true, 'flex');
  positionToolbar();
}
function positionToolbar() {
  if (!selected || !selected.isConnected) { show(floatToolbar, false); return; }
  const rect = selected.getBoundingClientRect(), frect = frame.getBoundingClientRect();
  const maxLeft = window.innerWidth - floatToolbar.offsetWidth - 4;
  floatToolbar.style.left = Math.max(4, Math.min(frect.left + rect.left, maxLeft)) + 'px';
  floatToolbar.style.top = Math.max(frect.top + 4, Math.min(frect.top + rect.top - 38, frect.bottom - 40)) + 'px';
}
window.addEventListener('scroll', positionToolbar, true);
window.addEventListener('resize', positionToolbar);

function editTextOf(el) {
  setEditorAttr(el, 'contenteditable', 'true');
  el.focus();
  el.addEventListener('blur', () => { restoreEditorAttr(el, 'contenteditable'); syncHtmlFromFrame(); }, { once: true });
}

/* ---------- Images become real project files (not giant data: URLs inside the HTML) ---------- */
function pickImageFile() {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = () => resolve(input.files[0] || null);
    input.click();
  });
}
async function addImageFile(file) {
  const dirs = filesOfKind('image').map(dirOf);
  const counts = dirs.reduce((m, d) => (m[d] = (m[d] || 0) + 1, m), {});
  const dir = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] ?? 'images';
  const clean = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'image.png';
  const path = uniquePath(dir ? dir + '/' + clean : clean);
  putFile(path, await readFileRecord(file, path));
  setStatus('Added ' + path + ' to the project.');
  return path;
}
async function replaceImage(img) {
  const file = await pickImageFile();
  if (!file || !img.isConnected) return;
  const path = await addImageFile(file);
  img.removeAttribute('srcset'); // otherwise the browser keeps showing the old responsive image
  img.setAttribute('src', assetUrl(path));
  syncHtmlFromFrame();
}

/* ---------- Insert ---------- */
function insertAfterSelected(node, anchor = selected) {
  if (!anchor || !anchor.isConnected || !anchor.parentElement || anchor.tagName === 'BODY') return false;
  anchor.parentElement.insertBefore(node, anchor.nextSibling);
  syncHtmlFromFrame();
  return true;
}
ui.insertTextBtn.addEventListener('click', () => {
  if (!selected) return;
  const p = frame.contentDocument.createElement('p');
  p.textContent = 'New text block — click "Edit text" to change this.';
  insertAfterSelected(p);
});
ui.insertImageBtn.addEventListener('click', async () => {
  if (!selected) return;
  const anchor = selected, file = await pickImageFile();
  if (!file || !anchor.isConnected) return;
  const path = await addImageFile(file);
  const img = frame.contentDocument.createElement('img');
  img.setAttribute('src', assetUrl(path));
  img.setAttribute('alt', '');
  img.style.maxWidth = '300px';
  insertAfterSelected(img, anchor);
});
ui.insertLinkBtn.addEventListener('click', async () => {
  if (!selected) return;
  const anchor = selected;
  const text = await uiPrompt('New link', 'Text shown for the link:', 'New link');
  if (text === null) return;
  const url = await pickLink('');
  if (url === null) return;
  const a = frame.contentDocument.createElement('a');
  a.setAttribute('href', url); a.textContent = text;
  insertAfterSelected(a, anchor);
});
