/* =====================================================================
   09 — Click-to-define terms: right-click a word in Edit Mode → write a
   definition → the word becomes clickable on the live site.
   The files this adds to your website (css/definitions.css,
   js/definitions.js) are written from the source in 10-site-templates.js;
   the definitions themselves live in data/definitions.json.
   ===================================================================== */
const { defContextMenu, defPanel, defTermInput, defTextInput, defLinksList, defAddLinkBtn, defRemoveBtn, defCancelBtn, defSaveBtn, defCloseBtn } = ui;
const DEFS_PATH = 'data/definitions.json';
const DEFINITIONS_CSS_PATH = 'css/definitions.css';
const DEFINITIONS_JS_PATH = 'js/definitions.js';

let defPendingRange = null; // Range to wrap when creating a NEW definition
let defEditingKey = null, defEditingEl = null; // when editing an EXISTING term

function getDefinitionsStore() {
  try { return JSON.parse((files[DEFS_PATH] || {}).text || '{}') || {}; } catch (e) { return {}; }
}
function saveDefinitionsStore(store) {
  const text = JSON.stringify(store, null, 2) + '\n';
  if (!files[DEFS_PATH]) putFile(DEFS_PATH, { kind: 'other', text }); else setFileText(DEFS_PATH, text);
  bakeDefinitionsIntoPages(store);
}

/* Bakes the definitions into every page that uses definitions.js as window.__SITE_DEFINITIONS__,
   so click-to-define works even when the exported file is opened straight from disk
   (browsers block fetch() of local files). */
const SITE_DEFS_TAG_RE = /[ \t]*<script id="site-definitions-data">[\s\S]*?<\/script>\s*\n?/;
const usesDefinitionsJs = text => /definitions\.js["']/.test(text);
function bakeDefinitionsIntoPages(store) {
  const tag = '  <script id="site-definitions-data">window.__SITE_DEFINITIONS__ = ' + jsonForScript(store) + ';</' + 'script>\n';
  let rebuild = false;
  htmlPaths().forEach(p => {
    let text = files[p].text || '';
    if (!usesDefinitionsJs(text)) return;
    if (SITE_DEFS_TAG_RE.test(text)) text = replaceOnce(text, SITE_DEFS_TAG_RE, tag);
    else {
      const m = text.match(/[ \t]*<script[^>]*\bsrc=["'][^"']*definitions\.js["'][^>]*>\s*<\/script>/);
      if (m) text = replaceOnce(text, m[0], tag + m[0]);
      else if (/<\/head>/i.test(text)) text = replaceOnce(text, /<\/head>/i, tag + '</head>');
    }
    if (text !== files[p].text) { setFileText(p, text); if (p === currentPreviewPath) rebuild = true; }
  });
  if (rebuild) buildPreview(currentPreviewPath);
}

/* Creates the definitions CSS/JS/JSON files the first time (linking them into every page),
   then makes sure `path` links both. */
function ensureDefinitionAssetsLinked(path) {
  let firstTime = false;
  if (!files[DEFINITIONS_CSS_PATH]) { putFile(DEFINITIONS_CSS_PATH, { kind: 'css', text: DEFINITIONS_CSS_SRC }); firstTime = true; }
  if (!files[DEFINITIONS_JS_PATH]) { putFile(DEFINITIONS_JS_PATH, { kind: 'js', text: DEFINITIONS_JS_SRC }); firstTime = true; }
  if (!files[DEFS_PATH]) putFile(DEFS_PATH, { kind: 'other', text: '{}\n' });
  let rebuild = false;
  (firstTime ? htmlPaths() : [path]).forEach(p => {
    const dir = dirOf(p), linked = getLinkedProjectFiles(p);
    let text = files[p].text || '';
    if (!linked.has(DEFINITIONS_CSS_PATH)) {
      const t = `  <link rel="stylesheet" href="${relPath(dir, DEFINITIONS_CSS_PATH)}">\n`;
      text = /<\/head>/i.test(text) ? replaceOnce(text, /<\/head>/i, t + '</head>') : t + text;
    }
    if (!linked.has(DEFINITIONS_JS_PATH)) {
      const t = `  <script src="${relPath(dir, DEFINITIONS_JS_PATH)}"></` + 'script>\n';
      text = /<\/body>/i.test(text) ? replaceOnce(text, /<\/body>/i, t + '</body>') : text + '\n' + t;
    }
    if (text !== files[p].text) {
      setFileText(p, text);
      recordLinkedAssets(p, [DEFINITIONS_CSS_PATH, DEFINITIONS_JS_PATH]);
      if (p === currentPreviewPath) rebuild = true;
    }
  });
  if (firstTime) renderTree();
  if (rebuild) buildPreview(currentPreviewPath);
}

/* The word under a right-click when nothing is selected. */
function wordRangeAtPoint(fdoc, x, y) {
  let range = null;
  if (fdoc.caretRangeFromPoint) range = fdoc.caretRangeFromPoint(x, y);
  else if (fdoc.caretPositionFromPoint) {
    const pos = fdoc.caretPositionFromPoint(x, y);
    if (pos) { range = fdoc.createRange(); range.setStart(pos.offsetNode, pos.offset); }
  }
  if (!range || range.startContainer.nodeType !== 3) return null;
  const node = range.startContainer, text = node.textContent, isWord = c => !!c && /[\p{L}\p{N}'-]/u.test(c);
  let start = range.startOffset, end = start;
  if (!isWord(text[start]) && !isWord(text[start - 1])) return null;
  while (start > 0 && isWord(text[start - 1])) start--;
  while (end < text.length && isWord(text[end])) end++;
  const wr = fdoc.createRange();
  wr.setStart(node, start); wr.setEnd(node, end);
  return wr;
}

function openDefContextMenu(fx, fy, targetEl) {
  const fdoc = frame.contentDocument;
  if (!fdoc) return;
  const termEl = targetEl && targetEl.closest && targetEl.closest('.def-term');
  defContextMenu.innerHTML = '';
  const item = (label, fn, danger) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label });
    if (danger) b.classList.add('danger');
    b.addEventListener('click', () => { show(defContextMenu, false); fn(); });
    defContextMenu.appendChild(b);
  };
  if (termEl) {
    const key = termEl.getAttribute('data-def');
    item('✏️ Edit definition', () => openDefPanelForEdit(termEl, key));
    item('🎨 Edit style (color, underline, font…)', () => selectElement(termEl));
    item('🚫 Remove highlight', () => removeDefTerm(termEl), true);
  } else {
    const sel = fdoc.getSelection();
    const range = sel && !sel.isCollapsed && sel.toString().trim() ? sel.getRangeAt(0).cloneRange() : wordRangeAtPoint(fdoc, fx, fy);
    const label = range ? range.toString().trim() : '';
    if (!label) return; // nothing sensible to define here
    item(`📖 Add definition for “${label.length > 24 ? label.slice(0, 24) + '…' : label}”`, () => openDefPanelForNew(range));
  }
  const frect = frame.getBoundingClientRect();
  defContextMenu.style.left = Math.max(frect.left + fx, 4) + 'px';
  defContextMenu.style.top = Math.max(frect.top + fy, 4) + 'px';
  show(defContextMenu, true, 'flex');
}
document.addEventListener('click', e => { if (!defContextMenu.contains(e.target)) show(defContextMenu, false); });
window.addEventListener('resize', () => show(defContextMenu, false));

function addDefLinkRow(text = '', url = '') {
  const row = document.createElement('div');
  row.className = 'defLinkRow';
  row.innerHTML = '<input type="text" class="defLinkText" placeholder="Link label"><input type="text" class="defLinkUrl" placeholder="https://..."><button type="button" title="Remove link">✕</button>';
  row.children[0].value = text; row.children[1].value = url;
  row.children[2].addEventListener('click', () => row.remove());
  defLinksList.appendChild(row);
}
defAddLinkBtn.addEventListener('click', () => addDefLinkRow());

function openDefPanel({ term, definition = '', links = [], editing }) {
  defTermInput.value = term;
  defTermInput.disabled = editing; // an existing term's visible word is edited on the page itself
  defTextInput.value = definition;
  defLinksList.innerHTML = '';
  links.forEach(l => addDefLinkRow(l.text, l.url));
  show(defRemoveBtn, editing, 'inline-block');
  show(defPanel, true, 'flex');
  defTextInput.focus();
}
function closeDefPanel() { show(defPanel, false); defPendingRange = defEditingKey = defEditingEl = null; }
function openDefPanelForNew(range) {
  defEditingKey = defEditingEl = null;
  defPendingRange = range;
  openDefPanel({ term: range.toString().trim(), editing: false });
}
function openDefPanelForEdit(termEl, key) {
  const entry = getDefinitionsStore()[key] || {};
  defEditingKey = key; defEditingEl = termEl; defPendingRange = null;
  openDefPanel({ term: entry.term || termEl.textContent, definition: entry.definition, links: entry.links || [], editing: true });
}
defCloseBtn.addEventListener('click', closeDefPanel);
defCancelBtn.addEventListener('click', closeDefPanel);
defRemoveBtn.addEventListener('click', () => { if (defEditingEl) removeDefTerm(defEditingEl); closeDefPanel(); });

function slugifyTerm(s, store) {
  const base = (s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'term';
  let key = base, n = 2;
  while (store[key]) key = base + '-' + n++;
  return key;
}
defSaveBtn.addEventListener('click', () => {
  const term = defTermInput.value.trim(), definition = defTextInput.value.trim();
  if (!term) { defTermInput.focus(); return uiAlert('Missing term', 'Please enter the word or phrase being defined.'); }
  const links = [...defLinksList.querySelectorAll('.defLinkRow')].map(r => ({ text: r.querySelector('.defLinkText').value.trim(), url: r.querySelector('.defLinkUrl').value.trim() })).filter(l => l.url);
  const store = getDefinitionsStore();
  if (defEditingKey) {
    store[defEditingKey] = { term, definition, links };
    saveDefinitionsStore(store);
    closeDefPanel();
    return setStatus(`Updated definition for "${term}".`);
  }
  if (!defPendingRange) return closeDefPanel();
  const key = slugifyTerm(term, store);
  const span = frame.contentDocument.createElement('span');
  span.className = 'def-term';
  span.setAttribute('data-def', key);
  try { defPendingRange.surroundContents(span); }
  catch (err) { span.appendChild(defPendingRange.extractContents()); defPendingRange.insertNode(span); }
  syncHtmlFromFrame();
  ensureDefinitionAssetsLinked(currentPreviewPath);
  store[key] = { term, definition, links };
  saveDefinitionsStore(store);
  closeDefPanel();
  setStatus(`Added a definition for "${term}". It's underlined and clickable on the live site.`);
});

function removeDefTerm(termEl) {
  const key = termEl.getAttribute('data-def'), parent = termEl.parentNode;
  if (!parent) return;
  termEl.replaceWith(...termEl.childNodes);
  parent.normalize();
  syncHtmlFromFrame();
  // Only drop the stored definition if no page still uses this key (copies/duplicates share it).
  const stillUsed = key && htmlPaths().some(p => (files[p].text || '').includes(`data-def="${key}"`));
  if (key && !stillUsed) { const store = getDefinitionsStore(); delete store[key]; saveDefinitionsStore(store); }
  setStatus('Removed definition highlight.');
}

/* Drag-resize the definition panel from its left edge. */
(() => {
  const handle = defPanel.querySelector('.defResize');
  let dragging = false;
  handle.addEventListener('mousedown', e => { dragging = true; e.preventDefault(); });
  window.addEventListener('mousemove', e => { if (dragging) defPanel.style.width = Math.min(640, Math.max(260, window.innerWidth - e.clientX)) + 'px'; });
  window.addEventListener('mouseup', () => { dragging = false; });
})();
