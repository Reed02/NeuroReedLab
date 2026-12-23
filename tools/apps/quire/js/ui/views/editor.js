/**
 * Document editor.
 * - contenteditable surface (formatting via execCommand — adequate for Phase 1;
 *   see ARCHITECTURE.md for the planned replacement)
 * - autosave with an honest status indicator (only says "Saved" after the
 *   storage write has committed)
 * - outline with section reorder/delete, template completeness, and guidance
 *   for the section under the cursor
 */
import { h, icon } from '../../core/dom.js';
import { href } from '../../core/router.js';
import { debounce, relativeTime, htmlToText } from '../../core/util.js';
import { createAssist } from '../assist.js';
import { aiAvailable } from '../../ai/client.js';
import { sanitizeHtml, textToHtml } from '../../domain/sanitize.js';
import { typeOptions } from '../importFlow.js';
import { createCiteTools } from '../citeTools.js';
import { getTypeOrBlank } from '../../data/documentTypes.js';
import { checkCompleteness, sectionHtml } from '../../domain/documents.js';
import { exportDocument } from '../../domain/export.js';
import { menuButton, emptyState, typeBadge } from '../components.js';
import { toast, confirmDialog, formDialog } from '../shell.js';

export { sanitizeHtml as sanitizePaste } from '../../domain/sanitize.js';

export async function render({ el, repo, params, go, workspace = {} }) {
  let doc = await repo.documents.get(params.id);
  if (!doc) {
    el.replaceChildren(h('div', { class: 'page' }, emptyState('Document not found', 'It may have been deleted.', h('a', { class: 'btn btn-secondary', href: '#/documents' }, 'Back to documents'))));
    return;
  }
  doc = await repo.documents.update(doc.id, { lastOpenedAt: new Date().toISOString() }, { touch: false });
  const type = getTypeOrBlank(doc.typeId);
  const projects = await repo.projects.list();
  const project = projects.find((p) => p.id === doc.projectId);

  // ---------- Save state ----------
  let dirty = false;
  let saving = null;
  const status = h('span', { class: 'save-status', id: 'save-status', 'aria-live': 'polite' });
  const setStatus = (state, text) => {
    status.dataset.state = state;
    status.textContent = text;
  };
  setStatus('saved', `Saved ${relativeTime(doc.updatedAt)}`);

  async function saveNow() {
    if (!dirty) return saving;
    dirty = false;
    setStatus('saving', 'Saving…');
    const changes = { title: titleInput.value.trim() || 'Untitled document', contentHtml: surface.innerHTML };
    saving = repo.documents
      .update(doc.id, changes)
      .then((d) => {
        doc = d;
        if (!dirty) setStatus('saved', 'Saved');
        wordCount.textContent = `${d.wordCount} words`;
      })
      .catch((err) => {
        console.error(err);
        dirty = true;
        setStatus('error', 'Not saved — will retry');
        scheduleSave();
      });
    return saving;
  }
  const scheduleSave = debounce(saveNow, 700);
  const markDirty = () => {
    dirty = true;
    setStatus('unsaved', 'Unsaved changes');
    scheduleSave();
  };

  // ---------- Title ----------
  const titleInput = h('input', { class: 'doc-title-input', id: 'doc-title-input', 'aria-label': 'Document title', value: doc.title, autocomplete: 'off' });
  titleInput.value = doc.title;
  titleInput.addEventListener('input', markDirty);
  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      surface.focus();
    }
  });

  // ---------- Surface ----------
  const surface = h('div', {
    class: 'doc-surface',
    id: 'doc-surface',
    contenteditable: 'true',
    spellcheck: 'true',
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-label': 'Document content',
    html: doc.contentHtml || '<p><br></p>',
  });

  const refreshPlaceholders = () => {
    for (const p of surface.querySelectorAll('p[data-ph]')) p.classList.toggle('is-empty', p.textContent.trim() === '' && !p.querySelector('img,table'));
  };

  surface.addEventListener('input', () => {
    if (!surface.firstElementChild) surface.innerHTML = '<p><br></p>';
    refreshPlaceholders();
    markDirty();
    refreshOutlineSoon();
  });
  surface.addEventListener('paste', (e) => {
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    if (!html && !text) return;
    e.preventDefault();
    document.execCommand('insertHTML', false, html ? sanitizeHtml(html) : textToHtml(text));
  });
  surface.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      dirty = true;
      saveNow().then(() => toast('Saved', { kind: 'success', timeout: 1200 }));
    }
  });

  const exec = (cmd, value = null) => {
    surface.focus();
    document.execCommand(cmd, false, value);
    surface.dispatchEvent(new Event('input'));
    syncToolbar();
  };

  // ---------- Toolbar ----------
  const blockSelect = h(
    'select',
    { class: 'tb-select', 'aria-label': 'Text style' },
    [['p', 'Paragraph'], ['h2', 'Section heading'], ['h3', 'Subheading'], ['blockquote', 'Quote']].map(([v, l]) => h('option', { value: v }, l)),
  );
  blockSelect.addEventListener('mousedown', saveSelection);
  blockSelect.addEventListener('change', () => {
    restoreSelection();
    exec('formatBlock', `<${blockSelect.value}>`);
  });

  // ---------- Assistive AI ----------
  const assist = createAssist({
    surface,
    enabled: aiAvailable(workspace),
    unavailableReason: 'To turn on writing help, add a free Gemini API key in Settings → Writing help (takes about a minute).',
    getContext(node) {
      const hs = headings();
      let block = node;
      while (block && block.parentElement !== surface) block = block.parentElement;
      let hd = block;
      while (hd && hd.tagName !== 'H2') hd = hd.previousElementSibling;
      if (!hd && block?.tagName !== 'H2') hd = null;
      const nodes = hd ? sectionNodes(hd) : [];
      const title = hd?.textContent.trim() || '';
      const sec = type.template.sections.find((x) => x.key === hd?.dataset.section) || type.template.sections.find((x) => x.title.toLowerCase() === title.toLowerCase());
      const currentProject = projects.find((p) => p.id === doc.projectId);
      return {
        documentType: type.id === 'blank' ? undefined : type.name,
        sectionTitle: title,
        sectionGuidance: sec?.guidance,
        sectionText: htmlToText(nodes.slice(1).map((n) => n.outerHTML).join('')),
        outline: hs.map((x) => x.textContent.trim()).filter(Boolean),
        brief: doc.brief || undefined,
        projectInstructions: currentProject?.instructions || undefined,
        lastBlock: nodes.at(-1),
      };
    },
  });

  // ---------- Citations ----------
  const appSettings = await repo.settings.get();
  const cite = createCiteTools({
    surface,
    repo,
    getDoc: () => doc,
    async setDocFields(fields) {
      await saveNow();
      doc = await repo.documents.update(doc.id, fields, { touch: false });
    },
    getProjectId: () => doc.projectId,
    onChange: () => {
      refreshPlaceholders();
      markDirty();
      refreshOutlineSoon();
    },
    defaultStyle: appSettings.citationStyle || 'apa',
  });

  const tbBtn = (label, content, onClick, cmd) =>
    h('button', { type: 'button', class: 'tb-btn', title: label, 'aria-label': label, dataset: cmd ? { cmd } : {}, on: { mousedown: (e) => e.preventDefault(), click: onClick } }, content);

  const toolbar = h(
    'div',
    { class: 'toolbar', role: 'toolbar', 'aria-label': 'Formatting' },
    blockSelect,
    h('span', { class: 'tb-sep' }),
    tbBtn('Bold (Ctrl+B)', h('b', {}, 'B'), () => exec('bold'), 'bold'),
    tbBtn('Italic (Ctrl+I)', h('i', {}, 'I'), () => exec('italic'), 'italic'),
    tbBtn('Underline (Ctrl+U)', h('u', {}, 'U'), () => exec('underline'), 'underline'),
    h('span', { class: 'tb-sep' }),
    tbBtn('Bulleted list', '•≡', () => exec('insertUnorderedList'), 'insertUnorderedList'),
    tbBtn('Numbered list', '1≡', () => exec('insertOrderedList'), 'insertOrderedList'),
    cite.citeBtn,
    tbBtn('Insert table', '▦', () => exec('insertHTML', '<table><thead><tr><th>Heading</th><th>Heading</th><th>Heading</th></tr></thead><tbody><tr><td><br></td><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table><p><br></p>')),
    h('span', { class: 'tb-sep' }),
    tbBtn('Undo', icon('undo', 16), () => exec('undo')),
    tbBtn('Redo', icon('redo', 16), () => exec('redo')),
    assist.toolbarGroup,
  );

  let savedRange = null;
  function saveSelection() {
    const sel = getSelection();
    if (sel.rangeCount && surface.contains(sel.anchorNode)) savedRange = sel.getRangeAt(0).cloneRange();
  }
  function restoreSelection() {
    if (!savedRange) return;
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(savedRange);
  }

  function currentBlock() {
    const sel = getSelection();
    if (!sel.rangeCount || !surface.contains(sel.anchorNode)) return null;
    let n = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
    while (n && n.parentElement !== surface) n = n.parentElement;
    return n;
  }

  function syncToolbar() {
    const block = currentBlock();
    if (!block) return;
    const tag = block.tagName.toLowerCase();
    blockSelect.value = ['h2', 'h3', 'blockquote'].includes(tag) ? tag : 'p';
    for (const b of toolbar.querySelectorAll('[data-cmd]')) b.classList.toggle('on', document.queryCommandState(b.dataset.cmd));
    updateGuidance(block);
  }
  const onSelChange = () => {
    if (surface.contains(getSelection().anchorNode)) {
      syncToolbar();
      assist.onSelectionChange();
    }
  };
  document.addEventListener('selectionchange', onSelChange);

  // ---------- Sections (outline) ----------
  const headings = () => [...surface.children].filter((n) => n.tagName === 'H2');
  const sectionNodes = (hd) => {
    const nodes = [hd];
    let n = hd.nextElementSibling;
    while (n && n.tagName !== 'H2') {
      nodes.push(n);
      n = n.nextElementSibling;
    }
    return nodes;
  };
  const afterStructureChange = () => {
    refreshPlaceholders();
    markDirty();
    refreshOutline();
  };

  function moveSection(i, dir) {
    const hs = headings();
    const target = hs[i + dir];
    if (!target) return;
    const nodes = sectionNodes(hs[i]);
    if (dir < 0) nodes.forEach((n) => surface.insertBefore(n, target));
    else {
      const tail = sectionNodes(target).at(-1);
      let ref = tail.nextSibling;
      nodes.forEach((n) => surface.insertBefore(n, ref));
    }
    afterStructureChange();
    nodes[0].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  async function deleteSection(i) {
    const hd = headings()[i];
    const nodes = sectionNodes(hd);
    const hasText = nodes.slice(1).some((n) => n.textContent.trim());
    if (hasText) {
      const ok = await confirmDialog({ title: `Delete “${hd.textContent}”?`, description: 'The heading and everything under it will be removed. This section has content.', confirmLabel: 'Delete section', danger: true });
      if (!ok) return;
    }
    nodes.forEach((n) => n.remove());
    if (!surface.firstElementChild) surface.innerHTML = '<p><br></p>';
    afterStructureChange();
  }

  function addTemplateSection(sec) {
    const order = type.template.sections.map((s) => s.key);
    const idx = order.indexOf(sec.key);
    const later = new Set(order.slice(idx + 1));
    const before = headings().find((hd) => later.has(hd.dataset.section));
    const frag = document.createRange().createContextualFragment(sectionHtml(sec));
    const first = frag.firstElementChild;
    if (before) surface.insertBefore(frag, before);
    else surface.append(frag);
    afterStructureChange();
    first.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  async function addCustomSection() {
    const r = await formDialog({ title: 'Add section', fields: [{ name: 'title', label: 'Section heading', required: true }], confirmLabel: 'Add' });
    if (!r?.title.trim()) return;
    const hd = h('h2', {}, r.title.trim());
    const p = h('p', {}, h('br'));
    surface.append(hd, p);
    afterStructureChange();
    hd.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const range = document.createRange();
    range.setStart(p, 0);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    surface.focus();
  }

  const outlineList = h('ol', { class: 'outline', id: 'outline' });
  const completeness = h('div', { class: 'completeness', id: 'completeness' });
  const guidance = h('div', { class: 'guidance', id: 'guidance', hidden: true });

  function refreshOutline() {
    const hs = headings();
    outlineList.replaceChildren(
      ...(hs.length
        ? hs.map((hd, i) =>
            h(
              'li',
              { class: 'outline-item' },
              h('button', { class: 'outline-link', type: 'button', on: { click: () => hd.scrollIntoView({ block: 'start', behavior: 'smooth' }) } }, hd.textContent.trim() || 'Untitled section'),
              h(
                'span',
                { class: 'outline-actions' },
                h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Move ${hd.textContent} up`, disabled: i === 0, on: { click: () => moveSection(i, -1) } }, icon('up', 14)),
                h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Move ${hd.textContent} down`, disabled: i === hs.length - 1, on: { click: () => moveSection(i, 1) } }, icon('down', 14)),
                h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Delete ${hd.textContent}`, on: { click: () => deleteSection(i) } }, icon('trash', 14)),
              ),
            ),
          )
        : [h('li', { class: 'muted small' }, 'No section headings yet. Use “Section heading” in the toolbar to add one.')]),
    );

    if (!type.template.sections.length) {
      completeness.replaceChildren();
      return;
    }
    const c = checkCompleteness(type, surface.innerHTML);
    const label = { written: 'Has content', empty: 'Empty', missing: 'Missing' };
    completeness.replaceChildren(
      h('div', { class: 'completeness-head' }, h('strong', {}, `${c.requiredWritten} of ${c.requiredTotal} required sections written`), h('progress', { max: c.requiredTotal, value: c.requiredWritten })),
      h(
        'ul',
        { class: 'completeness-list' },
        c.results.map((r) =>
          h(
            'li',
            { class: `state-${r.state}` },
            h('span', { class: 'dot', title: label[r.state] }),
            h('span', { class: 'cl-title' }, r.section.title, r.section.required ? '' : h('span', { class: 'muted' }, ' · optional')),
            r.state === 'missing' ? h('button', { class: 'link-btn', type: 'button', on: { click: () => addTemplateSection(r.section) } }, 'Add') : h('span', { class: 'sr-only' }, label[r.state]),
          ),
        ),
      ),
      h('p', { class: 'method-note small' }, '“Has content” only means the section isn’t empty. Quality review arrives with the evaluation engine.'),
    );
  }
  const refreshOutlineSoon = debounce(refreshOutline, 300);

  function updateGuidance(block) {
    let n = block;
    while (n && n.tagName !== 'H2') n = n.previousElementSibling;
    const key = n?.dataset.section;
    const title = n?.textContent.trim().toLowerCase();
    const sec = type.template.sections.find((s) => s.key === key) || type.template.sections.find((s) => s.title.toLowerCase() === title);
    if (!sec) {
      guidance.replaceChildren();
      guidance.hidden = true;
      return;
    }
    guidance.hidden = false;
    guidance.replaceChildren(
      h('p', { class: 'guidance-label small' }, 'Guidance for this section'),
      h('strong', {}, sec.title),
      h('p', { class: 'small' }, sec.guidance),
      sec.questions.length ? h('ul', { class: 'questions small' }, sec.questions.map((q) => h('li', {}, q))) : null,
    );
  }

  // ---------- Side panel ----------
  const projectSelect = h('select', { class: 'input', id: 'doc-project-select', 'aria-label': 'Project' }, h('option', { value: '' }, 'No project'), projects.map((p) => h('option', { value: p.id }, p.name)));
  projectSelect.value = doc.projectId || '';
  projectSelect.addEventListener('change', async () => {
    await saveNow();
    doc = await repo.documents.update(doc.id, { projectId: projectSelect.value || null });
    toast(projectSelect.value ? 'Moved to project' : 'Removed from project', { kind: 'success', timeout: 1500 });
  });

  const tagsInput = h('input', { class: 'input', id: 'doc-tags', placeholder: 'comma, separated', autocomplete: 'off' });
  tagsInput.value = doc.tags.join(', ');
  tagsInput.addEventListener('change', async () => {
    const tags = [...new Set(tagsInput.value.split(',').map((t) => t.trim()).filter(Boolean))];
    await saveNow();
    doc = await repo.documents.update(doc.id, { tags }, { touch: false });
    tagsInput.value = tags.join(', ');
  });

  const typeSelect = h('select', { class: 'input', id: 'doc-type-select', 'aria-label': 'Document type' }, typeOptions().map((o) => h('option', { value: o.value }, o.label)));
  typeSelect.value = typeSelect.querySelector(`option[value="${CSS.escape(doc.typeId)}"]`) ? doc.typeId : 'blank';
  typeSelect.addEventListener('change', async () => {
    await saveNow();
    const next = getTypeOrBlank(typeSelect.value);
    await repo.documents.update(doc.id, { typeId: next.id, templateId: next.template.id, templateVersion: next.template.provenance?.version ?? null }, { touch: false });
    toast(`Checklist now follows ${next.id === 'blank' ? 'no template' : next.name}. Your text wasn’t changed.`, { timeout: 2500 });
    go(`/doc/${doc.id}`); // re-render with the new template's checklist and guidance
  });

  const panel = h(
    'aside',
    { class: 'side-panel', id: 'side-panel', 'aria-label': 'Outline and guidance' },
    h('div', { class: 'side-head' }, h('h2', {}, 'Outline'), h('button', { class: 'icon-btn sm hide-desktop', 'aria-label': 'Close panel', on: { click: () => togglePanel(false) } }, icon('close', 16))),
    outlineList,
    h('button', { class: 'btn btn-ghost btn-sm', type: 'button', on: { click: addCustomSection } }, icon('plus', 14), 'Add section'),
    guidance,
    assist.stuckPanel,
    cite.panel,
    type.template.sections.length ? h('div', { class: 'side-block' }, h('h3', {}, 'Template checklist'), completeness) : null,
    doc.brief ? h('div', { class: 'side-block' }, h('h3', {}, 'Your original request'), h('p', { class: 'small prewrap brief' }, doc.brief)) : null,
    h(
      'div',
      { class: 'side-block' },
      h('h3', {}, 'Details'),
      h('label', { class: 'field', for: 'doc-type-select' }, h('span', { class: 'field-label' }, 'Document type'), typeSelect),
      h('label', { class: 'field', for: 'doc-project-select' }, h('span', { class: 'field-label' }, 'Project'), projectSelect),
      h('label', { class: 'field', for: 'doc-tags' }, h('span', { class: 'field-label' }, 'Tags'), tagsInput),
      type.id !== 'blank'
        ? h('p', { class: 'small muted' }, `Template: ${type.name}, ${type.template.variant} v${doc.templateVersion || type.template.provenance.version}. `, h('a', { class: 'link', href: href(`/templates/${type.id}`) }, 'View template'))
        : null,
    ),
  );

  let panelOpen = matchMedia('(min-width: 1100px)').matches;
  const outlineToggle = h('button', { class: 'btn btn-ghost btn-sm', id: 'toggle-outline', type: 'button', 'aria-controls': 'side-panel', on: { click: () => togglePanel(!panelOpen) } }, icon('outline', 16), h('span', { class: 'hide-mobile' }, 'Outline'));
  function togglePanel(open) {
    panelOpen = open;
    layout.classList.toggle('panel-open', open);
    outlineToggle.setAttribute('aria-expanded', String(open));
  }

  // ---------- Header ----------
  const wordCount = h('span', { class: 'meta-item', id: 'word-count' }, `${doc.wordCount} words`);
  const back = project ? { href: href(`/projects/${project.id}`), label: project.name } : { href: '#/documents', label: 'Documents' };

  const exportMenu = menuButton('Export', [
    { label: 'Markdown (.md)', onSelect: () => saveNow().then(() => exportDocument(doc, 'md')) },
    { label: 'HTML (.html)', onSelect: () => saveNow().then(() => exportDocument(doc, 'html')) },
    { label: 'Plain text (.txt)', onSelect: () => saveNow().then(() => exportDocument(doc, 'txt')) },
    { label: 'Print or save as PDF…', onSelect: () => saveNow().then(() => window.print()) },
  ]);
  exportMenu.querySelector('button').replaceChildren(icon('download', 16), h('span', { class: 'hide-mobile' }, 'Export'));
  exportMenu.querySelector('button').className = 'btn btn-ghost btn-sm';

  const header = h(
    'header',
    { class: 'editor-header' },
    h('a', { class: 'back-link', href: back.href }, icon('back', 16), h('span', {}, back.label)),
    h('div', { class: 'editor-header-right' }, status, outlineToggle, exportMenu),
  );

  const layout = h(
    'div',
    { class: 'editor-layout' },
    h(
      'div',
      { class: 'editor-main' },
      header,
      toolbar,
      assist.card,
      h(
        'div',
        { class: 'editor-scroll' },
        h(
          'article',
          { class: 'doc-page' },
          titleInput,
          h('div', { class: 'doc-meta' }, typeBadge(doc.typeId), wordCount),
          surface,
        ),
      ),
    ),
    panel,
  );

  el.replaceChildren(h('div', { class: 'page-editor' }, layout));
  try {
    document.execCommand('defaultParagraphSeparator', false, 'p');
  } catch {
    /* not supported everywhere */
  }
  togglePanel(panelOpen);
  refreshPlaceholders();
  refreshOutline();
  // Bring citations up to date (references may have been edited elsewhere); saves only if something changed.
  cite.refresh({ silent: true }).then((changed) => changed && markDirty());

  const firstEmpty = surface.querySelector('p.is-empty');
  if (doc.wordCount === 0 && firstEmpty) {
    const range = document.createRange();
    range.setStart(firstEmpty, 0);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    surface.focus({ preventScroll: true });
  }

  // ---------- Leaving ----------
  const onBeforeUnload = (e) => {
    if (dirty) {
      saveNow();
      e.preventDefault();
      e.returnValue = '';
    }
  };
  const onHidden = () => document.visibilityState === 'hidden' && saveNow();
  window.addEventListener('beforeunload', onBeforeUnload);
  document.addEventListener('visibilitychange', onHidden);

  return async function cleanup() {
    scheduleSave.cancel();
    assist.destroy();
    document.removeEventListener('selectionchange', onSelChange);
    window.removeEventListener('beforeunload', onBeforeUnload);
    document.removeEventListener('visibilitychange', onHidden);
    await saveNow();
  };
}
