/* =====================================================================
   03 — Importing files/folders, writing back to a folder, the file tree,
   "+ New File", and deleting files.
   ===================================================================== */
const {
  newFilePanel, newFileContextNote, newFileFolderSelect, newFileCustomFolderWrap, newFileCustomFolder, newFileNameInput,
  newFilePathPreview, newFileWarn, newFileCancelBtn, newFileCreateBtn,
} = ui;

/* ---------- Import ---------- */
const readAsText = file => file.text();
const readAsDataUrl = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
const isHiddenPath = path => path.split('/').some(seg => seg.startsWith('.') || seg === 'node_modules');

async function readFileRecord(file, path) {
  const ext = extOf(path);
  return TEXT_EXT.includes(ext)
    ? { kind: kindOf(ext), text: await readAsText(file) }
    : { kind: kindOf(ext), dataUrl: await readAsDataUrl(file) };
}

/* Opening a *folder* replaces the current project; "+ File" adds to it. */
async function loadProject(entries, { name, handle = null, replace }) {
  if (replace) {
    if (unsavedCount() && !await uiConfirm('Replace the open project?', `You have ${unsavedCount()} unsaved change(s) in "${projectName}". Opening another folder discards them.`, 'Discard and open', true)) return;
    resetProject();
    directoryHandle = handle;
    projectName = name || 'untitled';
    clearEditor();
  }
  setStatus('Loading ' + entries.length + ' file(s)…');
  autosavePaused = true;
  for (const { path, file } of entries) {
    putFile(path, await readFileRecord(file, path), { dirty: !replace, onDisk: !!handle && replace });
  }
  renderTree(); updateToolbarState(); updateFolderAccessUI();
  setStatus(`${Object.keys(files).length} file(s) loaded` + (directoryHandle ? ' with save access — saves update your folder directly.' : ''));
  try { if (replace) await offerAutosaveRestore(); } finally { autosavePaused = false; writeAutosave(); }
  if (!openPath) { const first = files['index.html'] ? 'index.html' : htmlPaths()[0]; if (first) openFile(first); }
}

folderInput.addEventListener('change', e => {
  const list = Array.from(e.target.files);
  if (!list.length) return;
  // webkitRelativePath starts with the picked folder's own name ("MySite/blog/a.html") —
  // strip it so paths are root-relative, like the live site and the save-access import.
  const name = list[0].webkitRelativePath.split('/')[0];
  const entries = list.map(file => ({ file, path: file.webkitRelativePath.split('/').slice(1).join('/') }))
    .filter(x => x.path && !isHiddenPath(x.path));
  loadProject(entries, { name, replace: true });
  folderInput.value = '';
});
fileInput.addEventListener('change', e => {
  const entries = Array.from(e.target.files).map(file => ({ file, path: file.name }));
  if (entries.length) loadProject(entries, { replace: !Object.keys(files).length, name: projectName });
  fileInput.value = '';
});

/* ---------- File System Access API (Chrome/Edge): open with write access ---------- */
openFolderEditBtn.addEventListener('click', async () => {
  if (!('showDirectoryPicker' in window)) {
    return uiAlert('Not supported in this browser', 'Saving straight into a folder needs Chrome or Edge. Use "📂 Open Folder" instead and export a ZIP when you\'re done.');
  }
  let handle;
  try { handle = await window.showDirectoryPicker({ mode: 'readwrite' }); }
  catch (e) { if (e.name !== 'AbortError') setStatus('Could not open folder: ' + e.message); return; }
  const entries = [];
  (async function walk(dir, prefix) {
    for await (const [name, entry] of dir.entries()) {
      const path = prefix ? prefix + '/' + name : name;
      if (isHiddenPath(path)) continue;
      if (entry.kind === 'file') entries.push({ path, file: await entry.getFile() });
      else await walk(entry, path);
    }
  })(handle, '').then(() => loadProject(entries, { name: handle.name, handle, replace: true }))
    .catch(e => setStatus('Could not read folder: ' + e.message));
});

async function dirHandleFor(path, create) {
  let h = directoryHandle;
  for (const part of path.split('/').slice(0, -1)) h = await h.getDirectoryHandle(part, { create });
  return h;
}
async function writeFileToHandle(path) {
  if (!directoryHandle || !files[path]) return false;
  try {
    const fh = await (await dirHandleFor(path, true)).getFileHandle(baseName(path), { create: true });
    const w = await fh.createWritable();
    await w.write(fileToBytes(files[path]));
    await w.close();
    markSaved(path); files[path].onDisk = true;
    return true;
  } catch (e) { console.warn('Could not write', path, e); return false; }
}
async function deleteFileFromHandle(path) {
  try { await (await dirHandleFor(path, false)).removeEntry(baseName(path)); return true; }
  catch (e) { if (e.name === 'NotFoundError') return true; console.warn('Could not delete', path, e); return false; }
}
/* Writes every changed file and removes files you deleted. Returns a summary string. */
async function saveAllToFolder() {
  if (!directoryHandle) return null;
  Object.keys(pendingHistory).forEach(flushPendingHistory);
  const dirty = Object.keys(files).filter(p => files[p].dirty);
  let saved = 0, removed = 0, failed = [];
  for (const p of dirty) (await writeFileToHandle(p)) ? saved++ : failed.push(p);
  for (const p of [...deletedPaths]) (await deleteFileFromHandle(p)) ? (deletedPaths.delete(p), removed++) : failed.push(p);
  notifyFileChange(null);
  if (!failed.length) clearAutosave();
  const msg = `Saved ${saved} file(s)` + (removed ? `, deleted ${removed}` : '') + ` in ${directoryHandle.name}/` +
    (failed.length ? ` — ${failed.length} failed (see console): ${failed.join(', ')}` : '') + (dirty.length || removed ? '' : ' — nothing had changed');
  setStatus(msg);
  return msg;
}

/* ---------- File tree ---------- */
const collapsedFolders = new Set();
const KIND_ICON = { html: '◆', css: '◈', js: '◇', image: '▦', other: '▪' };

function buildFolderTree(paths) {
  const root = { fullPath: '', files: [], folders: {} };
  paths.forEach(path => {
    const parts = path.split('/'); parts.pop();
    let node = root, acc = '';
    parts.forEach(part => {
      acc = acc ? acc + '/' + part : part;
      node = node.folders[part] = node.folders[part] || { name: part, fullPath: acc, files: [], folders: {} };
    });
    node.files.push(path);
  });
  return root;
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

function fileRow(path, depth) {
  const f = files[path];
  const row = el('div', 'tree-item' + (path === openPath ? ' active' : '') + (f.dirty ? ' dirty' : ''));
  row.style.paddingLeft = (8 + depth * 14) + 'px';
  row.title = path + (f.dirty ? ' (unsaved changes)' : '');
  row.append(el('span', null, KIND_ICON[f.kind] || '▪'), el('span', 'name', baseName(path)), el('span', 'dot', f.dirty ? '●' : ''));
  const del = el('span', 'del', '✕'); del.title = 'Delete';
  row.appendChild(del);
  row.addEventListener('click', e => { if (e.target !== del) openFile(path); });
  del.addEventListener('click', e => { e.stopPropagation(); deleteFileWithConfirm(path); });
  return row;
}
function renderFolderNode(node, container, depth) {
  Object.keys(node.folders).sort().forEach(name => {
    const sub = node.folders[name];
    const collapsed = collapsedFolders.has(sub.fullPath);
    const row = el('div', 'tree-folder-row' + (openPath && dirOf(openPath) === sub.fullPath ? ' current' : '') + (collapsed ? ' collapsed' : ''));
    row.style.paddingLeft = (8 + depth * 14) + 'px';
    row.title = sub.fullPath + '/';
    row.append(el('span', 'caret', '▾'), el('span', null, '📁 ' + name + '/'));
    row.addEventListener('click', () => { collapsed ? collapsedFolders.delete(sub.fullPath) : collapsedFolders.add(sub.fullPath); renderTree(); });
    const children = el('div', 'tree-folder-children' + (collapsed ? ' collapsed' : ''));
    container.append(row, children);
    renderFolderNode(sub, children, depth + 1);
    sub.files.sort().forEach(p => children.appendChild(fileRow(p, depth + 1)));
  });
}
function renderTree() {
  fileTreeBreadcrumb.textContent = !openPath ? 'No file open' : (dirOf(openPath) ? '📂 ' + dirOf(openPath) + '/' : '📂 (project root)');
  const paths = Object.keys(files).sort();
  fileTreeList.innerHTML = '';
  if (!paths.length) { fileTreeList.appendChild(el('div', 'tree-empty', 'No files yet. Open a folder or add files to get started.')); return; }
  const tree = buildFolderTree(paths);
  renderFolderNode(tree, fileTreeList, 0);
  tree.files.sort().forEach(p => fileTreeList.appendChild(fileRow(p, 0)));
}
const renderTreeSoon = rafThrottle(renderTree);
onFileChange(renderTreeSoon);

/* ---------- Delete ---------- */
async function deleteFileWithConfirm(path) {
  const onDisk = files[path] && files[path].onDisk && directoryHandle;
  const ok = await uiConfirm('Delete file?', `Delete "${path}"?` + (onDisk ? ' It will be removed from your folder the next time you save to the folder.' : ''), 'Delete', true);
  if (!ok) return;
  removeFile(path);
  if (currentPreviewPath === path) currentPreviewPath = null;
  if (openPath === path) { openPath = null; clearEditor(); }
  renderTree(); updateToolbarState(); updateUndoRedoButtons();
  setStatus('Deleted ' + path + (onDisk ? ' (will be removed from the folder on save)' : '') + '.');
}
deleteFileBtn.addEventListener('click', () => openPath && deleteFileWithConfirm(openPath));

/* ---------- + New File ---------- */
newFileBtn.addEventListener('click', openNewFileModal);

function collectFolders() {
  const set = new Set(['']);
  Object.keys(files).forEach(p => {
    let acc = '';
    dirOf(p).split('/').filter(Boolean).forEach(part => { acc = acc ? acc + '/' + part : part; set.add(acc); });
  });
  return [...set].sort();
}
function newFileTargetPath() {
  const dir = newFileFolderSelect.value === '__custom__'
    ? newFileCustomFolder.value.trim().replace(/^\/+|\/+$/g, '')
    : newFileFolderSelect.value;
  const name = newFileNameInput.value.trim().replace(/^\/+/, '');
  return { name, full: dir && name ? dir + '/' + name : name };
}
function updateNewFilePathPreview() {
  const { name, full } = newFileTargetPath();
  newFilePathPreview.textContent = name ? '→ ' + full : '→ (enter a file name above)';
  newFileWarn.textContent = name && files[full] ? 'A file already exists at this path.' : '';
  show(newFileWarn, !!newFileWarn.textContent);
}
function openNewFileModal() {
  const folders = collectFolders(), defaultDir = openPath ? dirOf(openPath) : '';
  newFileFolderSelect.innerHTML = '';
  folders.forEach(f => newFileFolderSelect.add(new Option(f ? '📁 ' + f + '/' : '📁 (project root)', f)));
  newFileFolderSelect.add(new Option('+ New folder…', '__custom__'));
  newFileFolderSelect.value = folders.includes(defaultDir) ? defaultDir : '';
  newFileContextNote.textContent = openPath ? `You're viewing "${openPath}", so its folder is pre-selected.` : 'Choose where this file goes, then give it a name.';
  show(newFileCustomFolderWrap, false);
  newFileCustomFolder.value = newFileNameInput.value = '';
  updateNewFilePathPreview();
  openModal(newFilePanel);
  newFileNameInput.focus();
}
newFileFolderSelect.addEventListener('change', () => { show(newFileCustomFolderWrap, newFileFolderSelect.value === '__custom__'); updateNewFilePathPreview(); });
newFileCustomFolder.addEventListener('input', updateNewFilePathPreview);
newFileNameInput.addEventListener('input', updateNewFilePathPreview);
newFileNameInput.addEventListener('keydown', e => { if (e.key === 'Enter') newFileCreateBtn.click(); });
newFileCancelBtn.addEventListener('click', () => closeModal(newFilePanel));

function newPageStarter(path) {
  const dir = dirOf(path);
  const inDir = kind => Object.keys(files).filter(p => dirOf(p) === dir && files[p].kind === kind);
  const css = inDir('css'), js = inDir('js');
  // Link a nav injector: one in this folder if there is one, otherwise any in the project.
  const injectors = findJsNavInjectors();
  const extraInjectors = js.some(p => injectors.includes(p)) ? [] : injectors;
  const scripts = [...js, ...extraInjectors.filter(p => !js.includes(p))];
  const hasInjector = scripts.some(p => injectors.includes(p));
  const depth = folderDepth(dir);
  const siteBase = hasInjector
    ? `  <!-- Set by the editor: this page is ${depth} folder${depth === 1 ? '' : 's'} deep, so nav.js can find the site root.\n       If you move this file, re-link nav.js with "Link CSS / JS" to recompute it. -->\n` +
      `  <script>window.SITE_BASE = "${siteBaseFor(dir)}";<\/script>\n  <div id="navbar"></div>\n` : '';
  const text = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>New Page</title>
${css.map(p => `  <link rel="stylesheet" href="${relPath(dir, p)}">`).join('\n')}
</head>
<body>
${siteBase}  <main>
    <h1>New Page</h1>
    <p>Edit this page in the editor.</p>
  </main>${hasInjector ? '\n  <div id="footer"></div>' : ''}
${scripts.map(p => `  <script src="${relPath(dir, p)}"><\/script>`).join('\n')}
</body>
</html>`;
  return { text, linked: [...css, ...scripts] };
}

newFileCreateBtn.addEventListener('click', async () => {
  const { name: rawName, full } = newFileTargetPath();
  const path = full.replace(/^\/+/, '');
  if (!rawName || path.endsWith('/')) { newFileNameInput.focus(); return uiAlert('Missing file name', 'Please enter a file name, e.g. about.html.'); }
  if (files[path]) return uiAlert('File exists', 'A file with that path already exists.');
  const ext = extOf(path), kind = kindOf(ext);
  if (!TEXT_EXT.includes(ext)) {
    if (kind === 'image') return uiAlert("Can't create an empty image", 'Use "+ File" to add an image from your computer, or "+ Image" in the sidebar while editing a page.');
    if (!await uiConfirm('Unrecognized file type', 'Create it as an empty text file anyway?', 'Create')) return;
  }
  let text = '';
  if (kind === 'html') {
    const starter = newPageStarter(path);
    text = starter.text;
    recordLinkedAssets(path, starter.linked);
  } else if (kind === 'css') text = '/* New stylesheet */\n';
  else if (kind === 'js') text = '// New script\n';
  putFile(path, { kind, text });
  closeModal(newFilePanel);
  renderTree(); updateToolbarState();
  openFile(path);
  setStatus('Created ' + path);
});
