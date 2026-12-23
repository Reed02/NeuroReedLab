/* =====================================================================
   08 — Toolbar enable/disable state, pre-export validation, Save/Export,
   unsaved-change protection (badge, close-tab warning, Ctrl/Cmd+S) and
   crash-recovery autosave (IndexedDB).
   ===================================================================== */
const {
  validatePanel, validateResults, validateCloseBtn, validateExportBtn,
  savePanel, folderAccessBanner, folderAccessName, noFolderAccessBanner, saveAllToFolderRow, saveAllToFolderBtn, saveCurrentToFolderBtn,
  saveFileName, saveCancelBtn, saveCurrentSameBtn, saveCurrentAsBtn, saveAllZipBtn,
} = ui;

const hasFiles = () => Object.keys(files).length > 0;
const hasHtmlOpen = () => !!(openPath && files[openPath] && files[openPath].kind === 'html');

/* ---------- Toolbar state ---------- */
function updateToolbarState() {
  const loaded = hasFiles(), htmlOpen = hasHtmlOpen();
  newFileBtn.disabled = !loaded;
  validateBtn.disabled = !loaded;
  saveBtn.disabled = !loaded;
  linkFilesToolbarBtn.disabled = linkFilesBtn.disabled = !htmlOpen;
  navbarBtn.disabled = !loaded;
  editToggle.disabled = !htmlOpen;
  let banner = '';
  if (loaded) {
    const injectors = findJsNavInjectors();
    if (injectors.length) banner = '🧭 JS navbar detected: ' + injectors[0];
    else {
      const n = htmlPaths().filter(p => readDoc(p).querySelector('nav')).length;
      if (n) banner = '🧭 HTML navbars on ' + n + ' page(s)';
    }
  }
  navDetectBannerText.textContent = banner;
  show(navDetectBanner, !!banner);
}
navDetectBannerEdit.addEventListener('click', openNavbarPanel);

function updateDirtyBadge() {
  const n = unsavedCount();
  dirtyBadge.textContent = n ? n + ' unsaved' : '';
  dirtyBadge.title = n ? 'Files with changes that are not saved yet (marked ● in the file tree). Ctrl/Cmd+S saves.' : '';
  show(dirtyBadge, !!n, 'inline-block');
}
onFileChange(rafThrottle(updateDirtyBadge));
window.addEventListener('beforeunload', e => { if (unsavedCount()) { e.preventDefault(); e.returnValue = ''; } });

quickStartToggle.addEventListener('click', () => {
  const open = quickStartContent.hidden;
  quickStartContent.hidden = !open;
  quickStartToggle.textContent = open ? '⚡ Quick Start ▾' : '⚡ Quick Start ▸';
});
linkFilesToolbarBtn.addEventListener('click', () => {
  if (guard(hasHtmlOpen(), 'No HTML page open', 'Open an HTML file from the file tree first, then use Link Files to attach CSS and JS to it.')) linkFilesBtn.click();
});
validateBtn.addEventListener('click', () => { if (guard(hasFiles(), 'No project loaded', 'Open a folder first.')) runValidation(); });

/* ---------- Pre-export validation ---------- */
function runValidation() {
  const results = [], pages = htmlPaths();
  const add = r => results.push(r);
  const openLink = p => `<a class="valLink" data-open-path="${escapeAttrVal(p)}">${escHtml(p)}</a>`;
  add(pages.length ? { ok: true, msg: pages.length + ' HTML page(s) loaded.' } : { ok: false, msg: 'No HTML pages found in the project.', fix: 'Open a folder, or use + New File to create a page.' });

  const injectors = findJsNavInjectors(), navPages = pages.filter(p => readDoc(p).querySelector('nav')).length;
  if (injectors.length) add({ ok: true, msg: 'JS navbar found: ' + injectors[0] });
  else if (navPages) add({ ok: true, msg: 'HTML navbar found on ' + navPages + ' page(s).' });
  else add({ ok: false, warn: true, msg: 'No navbar detected.', fix: 'Use 🧭 Navigation in the toolbar to create one — or ignore this if the site has no nav.' });

  const broken = [], missing = [], linkedJs = new Set();
  pages.forEach(page => {
    const base = dirOf(page), doc = readDoc(page);
    doc.querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href').trim();
      if (!href || href.startsWith('#') || isExternalRef(href)) return;
      const r = resolveToFile(base, href);
      if (r != null && !files[r]) broken.push({ page, ref: href, resolved: r });
    });
    const check = (el, attr, type) => {
      const ref = el.getAttribute(attr);
      const r = ref && resolvePath(base, ref);
      if (r && !files[r]) missing.push({ page, ref, resolved: r, type });
    };
    doc.querySelectorAll('img[src], source[src], video[src], audio[src]').forEach(el => check(el, 'src', el.tagName === 'IMG' ? 'image' : 'media file'));
    doc.querySelectorAll('link[rel~="stylesheet"][href]').forEach(el => check(el, 'href', 'stylesheet'));
    doc.querySelectorAll('script[src]').forEach(el => { check(el, 'src', 'script'); const r = resolvePath(base, el.getAttribute('src')); if (r) linkedJs.add(r); });
  });

  if (!broken.length) add({ ok: true, msg: 'No broken internal links.' });
  else {
    add({ ok: false, msg: broken.length + ' broken internal link(s):' });
    broken.forEach(i => add({ ok: false, indent: true, openPath: i.page,
      msg: `"${i.page}" links to "${i.ref}", which doesn't exist (expected "${i.resolved}").`,
      fix: `Open ${openLink(i.page)}, then fix the link's path or create the missing page.` }));
  }
  if (!missing.length) add({ ok: true, msg: 'All linked CSS, JS, image and media files are present.' });
  else {
    add({ ok: false, msg: missing.length + ' missing file(s):' });
    missing.forEach(i => add({ ok: false, indent: true,
      msg: `"${i.page}" uses a ${i.type} at "${i.ref}", which doesn't exist (expected "${i.resolved}").`,
      fix: `Open ${openLink(i.page)} and relink it with 🔗 Link Files, or fix the path in Code view.` +
        (dirOf(i.page) && !i.ref.startsWith('../') ? ' Pages inside a folder usually need "../" to reach files at the project root.' : '') }));
  }
  // definitions.js and other helpers may load other scripts — so this is a warning, not an error.
  const orphans = filesOfKind('js').filter(p => !linkedJs.has(p));
  if (orphans.length) {
    add({ ok: false, warn: true, msg: orphans.length + ' JS file(s) not linked from any page:' });
    orphans.forEach(p => add({ ok: false, warn: true, indent: true, msg: `"${p}" isn't linked from any HTML page, so it never runs (unless another script loads it).`,
      fix: `Attach it to a page with 🔗 Link Files, or delete ${openLink(p)} if it's no longer needed.` }));
  }

  validateResults.innerHTML = '';
  results.forEach(r => {
    const row = document.createElement('div');
    row.className = 'valItem' + (r.indent ? ' valItem--indent' : '') + (r.ok ? ' ok' : r.warn ? ' warn' : ' bad');
    row.innerHTML = `<span class="icon">${r.ok ? '✓' : r.warn ? '⚠' : '✗'}</span><div class="valText"><div class="msg"></div>${r.fix ? '<div class="msg-fix">→ ' + r.fix + '</div>' : ''}</div>`;
    row.querySelector('.msg').textContent = r.msg;
    row.querySelectorAll('[data-open-path]').forEach(link => link.addEventListener('click', () => {
      const p = link.getAttribute('data-open-path');
      if (files[p]) { closeModal(validatePanel); openFile(p); }
    }));
    validateResults.appendChild(row);
  });
  const allOk = results.every(r => r.ok || r.warn);
  validateExportBtn.textContent = directoryHandle ? (allOk ? 'Save to folder ✓' : 'Save to folder anyway') : (allOk ? 'Export as ZIP ✓' : 'Export anyway (ZIP)');
  openModal(validatePanel);
}
validateCloseBtn.addEventListener('click', () => closeModal(validatePanel));
validateExportBtn.addEventListener('click', async () => {
  closeModal(validatePanel);
  if (directoryHandle) await saveAllToFolder(); else exportZip();
});

/* ---------- Save / Export ---------- */
function updateFolderAccessUI() {
  show(folderAccessBanner, !!directoryHandle);
  show(noFolderAccessBanner, !directoryHandle);
  show(saveAllToFolderRow, !!directoryHandle, 'flex');
  if (directoryHandle) folderAccessName.textContent = directoryHandle.name + '/';
}
saveBtn.addEventListener('click', () => {
  if (!guard(hasFiles(), 'Nothing to save', 'Open a project folder first.')) return;
  saveFileName.value = openPath || '';
  saveCurrentSameBtn.disabled = saveCurrentAsBtn.disabled = !openPath;
  saveCurrentToFolderBtn.disabled = !openPath || !directoryHandle;
  saveAllToFolderBtn.textContent = '💾 Save All Changes to Folder' + (unsavedCount() ? ` (${unsavedCount()})` : '');
  updateFolderAccessUI();
  openModal(savePanel);
});
saveCancelBtn.addEventListener('click', () => closeModal(savePanel));
/* Ctrl/Cmd+S: save straight to the folder when we have access, otherwise show the save options. */
async function saveShortcut() {
  if (!hasFiles()) return;
  if (directoryHandle) await saveAllToFolder(); else saveBtn.click();
}
saveAllToFolderBtn.addEventListener('click', async () => { closeModal(savePanel); await saveAllToFolder(); });
saveCurrentToFolderBtn.addEventListener('click', async () => {
  if (!directoryHandle || !openPath) return;
  flushPendingHistory(openPath);
  const ok = await writeFileToHandle(openPath);
  notifyFileChange(openPath);
  closeModal(savePanel);
  setStatus(ok ? `Saved ${openPath} to ${directoryHandle.name}/` : 'Could not save — check the browser console for details.');
});

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = baseName(filename);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
saveCurrentSameBtn.addEventListener('click', () => {
  if (!openPath) return;
  downloadBlob(openPath, new Blob([fileToBytes(files[openPath])]));
  closeModal(savePanel);
  setStatus('Downloaded ' + openPath);
});
saveCurrentAsBtn.addEventListener('click', () => {
  if (!openPath) return;
  const name = saveFileName.value.trim() || openPath;
  downloadBlob(name, new Blob([fileToBytes(files[openPath])]));
  closeModal(savePanel);
  setStatus('Downloaded as ' + name);
});
function exportZip() {
  Object.keys(pendingHistory).forEach(flushPendingHistory);
  const paths = Object.keys(files).sort();
  if (!paths.length) return;
  downloadBlob((projectName || 'project') + '.zip', buildZip(paths.map(path => ({ path, bytes: fileToBytes(files[path]) }))));
  paths.forEach(markSaved);
  deletedPaths.clear();
  notifyFileChange(null);
  clearAutosave();
  setStatus(`Exported ${projectName || 'project'}.zip with ${paths.length} file(s) — unzip it over your project folder.`);
}
saveAllZipBtn.addEventListener('click', () => { closeModal(savePanel); exportZip(); });

/* ---------- Crash-recovery autosave ---------- */
// Unsaved changes are copied to this browser's IndexedDB a moment after each edit. If the tab
// crashes or is closed by accident, re-opening the same folder offers to bring them back.
// Purely a safety net: it never writes to your folder by itself.
const AUTOSAVE_DB = 'site-editor-autosave';
function idb() {
  return new Promise((res, rej) => {
    try {
      const req = indexedDB.open(AUTOSAVE_DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('projects');
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    } catch (e) { rej(e); }
  });
}
async function idbDo(mode, fn) {
  try {
    const db = await idb();
    return await new Promise((res, rej) => {
      const tx = db.transaction('projects', mode), req = fn(tx.objectStore('projects'));
      tx.oncomplete = () => res(req && req.result);
      tx.onerror = () => rej(tx.error);
    });
  } catch (e) { console.warn('[autosave]', e); return null; }
}
let autosavePaused = false; // true while a folder is loading
const writeAutosave = debounce(() => {
  if (!hasFiles() || autosavePaused) return;
  const changed = {};
  Object.entries(files).forEach(([p, f]) => { if (f.dirty) changed[p] = { kind: f.kind, text: f.text, dataUrl: f.dataUrl }; });
  if (!Object.keys(changed).length && !deletedPaths.size) { clearAutosave(); return; }
  idbDo('readwrite', s => s.put({ time: Date.now(), files: changed, deleted: [...deletedPaths] }, projectName));
}, 1500);
const clearAutosave = () => idbDo('readwrite', s => s.delete(projectName));
onFileChange(() => writeAutosave());

async function offerAutosaveRestore() {
  const saved = await idbDo('readonly', s => s.get(projectName));
  if (!saved || (!Object.keys(saved.files || {}).length && !(saved.deleted || []).length)) return;
  const n = Object.keys(saved.files).length + saved.deleted.length;
  const ok = await uiConfirm('Restore unsaved changes?',
    `This browser kept ${n} unsaved change(s) to "${projectName}" from ${new Date(saved.time).toLocaleString()}. Restore them? (They'll show as unsaved until you save.)`,
    'Restore', false);
  if (!ok) { clearAutosave(); return; }
  Object.entries(saved.files).forEach(([p, rec]) => {
    const prev = files[p];
    putFile(p, rec, { dirty: true, onDisk: !!(prev && prev.onDisk) });
    if (prev) files[p].saved = prev.saved;
    markDirty(p);
  });
  saved.deleted.forEach(p => removeFile(p));
  renderTree(); updateToolbarState();
  if (openPath && files[openPath]) openFile(openPath);
  setStatus(`Restored ${n} unsaved change(s).`);
}
