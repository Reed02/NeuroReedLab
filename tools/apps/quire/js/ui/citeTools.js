/**
 * Citations in the editor: insert in-text citations from the reference
 * library, keep their numbering/format current, and generate the
 * bibliography. Citations are <cite data-ref="id"> elements; the bibliography
 * is a generated <div data-bibliography> block (edit references, not the list).
 */
import { h } from '../core/dom.js';
import { STYLES, getStyle, inText, buildBibliography, formatEntry } from '../domain/citations.js';
import { addByDoi, verificationBadge } from './referenceDialogs.js';
import { toast } from './shell.js';

const REF_HEADING = /^(references|bibliography|works cited|reference list|sources)$/i;

export function createCiteTools({ surface, repo, getDoc, setDocFields, getProjectId, onChange, defaultStyle }) {
  let savedRange = null;
  const styleOf = () => getStyle(getDoc().citationStyle || defaultStyle).id;

  function saveRange() {
    const sel = getSelection();
    if (sel.rangeCount && surface.contains(sel.getRangeAt(0).commonAncestorContainer)) savedRange = sel.getRangeAt(0).cloneRange();
  }

  async function refsById() {
    return new Map((await repo.references.list()).map((r) => [r.id, r]));
  }

  /** Re-renders every citation and the bibliography. Returns whether anything changed. */
  async function refresh({ silent = false } = {}) {
    const before = surface.innerHTML;
    const byId = await refsById();
    const cites = [...surface.querySelectorAll('cite[data-ref]')];
    const style = styleOf();
    const bib = buildBibliography(cites.map((c) => c.dataset.ref), byId, style);
    for (const c of cites) {
      c.textContent = inText(byId.get(c.dataset.ref), style, bib.numbers.get(c.dataset.ref));
      c.classList.toggle('cite-missing', !byId.has(c.dataset.ref));
      c.setAttribute('contenteditable', 'false');
    }
    const div = surface.querySelector('[data-bibliography]');
    if (div) fillBibliography(div, bib);
    renderPanel(bib, cites.length);
    const changed = surface.innerHTML !== before;
    if (changed && !silent) onChange();
    return changed;
  }

  function fillBibliography(div, bib) {
    div.setAttribute('contenteditable', 'false');
    div.dataset.bibliography = styleOf();
    div.innerHTML = bib.entries.length ? bib.entries.map((e) => `<p>${e.html}</p>`).join('') : '<p class="muted">No citations yet.</p>';
  }

  async function insertBibliography() {
    const byId = await refsById();
    const cites = [...surface.querySelectorAll('cite[data-ref]')];
    if (!cites.length) return toast('Cite at least one source first (Cite button in the toolbar).');
    let div = surface.querySelector('[data-bibliography]');
    if (!div) {
      div = document.createElement('div');
      const heading = [...surface.children].find((n) => n.tagName === 'H2' && (n.dataset.section === 'references' || REF_HEADING.test(n.textContent.trim())));
      if (heading) {
        // Remove the empty placeholder paragraph(s) under the heading, then insert.
        let n = heading.nextElementSibling;
        while (n && n.tagName === 'P' && !n.textContent.trim()) {
          const next = n.nextElementSibling;
          n.remove();
          n = next;
        }
        heading.after(div);
      } else {
        const hd = document.createElement('h2');
        hd.textContent = getStyle(styleOf()).heading;
        surface.append(hd, div);
      }
    }
    fillBibliography(div, buildBibliography(cites.map((c) => c.dataset.ref), byId, styleOf()));
    await refresh({ silent: true });
    onChange();
    div.scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast('Bibliography updated', { kind: 'success', timeout: 1500 });
  }

  function insertCitation(ref) {
    surface.focus({ preventScroll: true });
    const sel = getSelection();
    sel.removeAllRanges();
    if (savedRange && surface.contains(savedRange.commonAncestorContainer)) sel.addRange(savedRange);
    else {
      const r = document.createRange();
      r.selectNodeContents(surface.lastElementChild || surface);
      r.collapse(false);
      sel.addRange(r);
    }
    if (!sel.getRangeAt(0).collapsed) sel.collapseToEnd();
    // Insert with the Range API: execCommand('insertHTML') moves non-editable
    // inline elements out of the paragraph in Chrome.
    const range = sel.getRangeAt(0);
    const el = document.createElement('cite');
    el.dataset.ref = ref.id;
    el.setAttribute('contenteditable', 'false');
    el.textContent = inText(ref, styleOf(), 1);
    const space = document.createTextNode('\u00a0');
    range.insertNode(space);
    range.insertNode(el);
    const after = document.createRange();
    after.setStartAfter(space);
    after.collapse(true);
    sel.removeAllRanges();
    sel.addRange(after);
    refresh({ silent: true }).then(() => onChange());
  }

  // ---------- Picker dialog ----------
  async function openPicker() {
    saveRange();
    const all = await repo.references.list();
    const projectId = getProjectId();
    const input = h('input', { type: 'search', class: 'input', id: 'cite-search', placeholder: 'Search your references', autocomplete: 'off' });
    const list = h('ul', { class: 'cite-picker-list', id: 'cite-list' });
    const dialog = h('dialog', { class: 'dialog dialog-wide' });
    const close = () => {
      dialog.close();
      dialog.remove();
    };
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      const matches = all
        .filter((r) => !q || [r.title, r.containerTitle, r.year, ...(r.authors || []).map((a) => a.family)].join(' ').toLowerCase().includes(q))
        .sort((a, b) => (b.projectId === projectId) - (a.projectId === projectId) || (a.authors?.[0]?.family || a.title).localeCompare(b.authors?.[0]?.family || b.title));
      list.replaceChildren(
        ...(matches.length
          ? matches.slice(0, 60).map((r) =>
              h(
                'li',
                {},
                h(
                  'button',
                  { type: 'button', class: 'cite-option', on: { click: () => (close(), insertCitation(r)) } },
                  h('span', { class: 'small', html: formatEntry(r, 'apa') }),
                  h('span', { class: 'doc-row-meta' }, verificationBadge(r), r.projectId && r.projectId === projectId ? h('span', { class: 'meta-item' }, 'This project') : null),
                ),
              ),
            )
          : [h('li', { class: 'muted small' }, all.length ? 'No matching references.' : 'Your library is empty. Add a source by DOI, or find papers in Research.')]),
      );
    };
    input.addEventListener('input', draw);
    dialog.append(
      h(
        'div',
        { class: 'dialog-body' },
        h('h2', { class: 'dialog-title' }, 'Cite a source'),
        input,
        list,
        h(
          'div',
          { class: 'dialog-actions' },
          h('button', { type: 'button', class: 'btn btn-ghost', on: { click: close } }, 'Cancel'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-secondary',
              on: {
                click: async () => {
                  close();
                  const ref = await addByDoi({ repo, projectId });
                  if (ref) insertCitation(ref);
                },
              },
            },
            'Add by DOI and cite…',
          ),
        ),
      ),
    );
    dialog.addEventListener('cancel', (e) => (e.preventDefault(), close()));
    document.body.append(dialog);
    dialog.showModal();
    draw();
    input.focus();
  }

  // ---------- Side panel block ----------
  const styleSel = h('select', { class: 'input', id: 'cite-style', 'aria-label': 'Citation style' }, STYLES.map((s) => h('option', { value: s.id }, s.name)));
  styleSel.value = styleOf();
  styleSel.addEventListener('change', async () => {
    await setDocFields({ citationStyle: styleSel.value });
    await refresh();
  });
  const summary = h('p', { class: 'small muted', id: 'cite-summary' });
  const bibBtn = h('button', { class: 'btn btn-secondary btn-sm', type: 'button', id: 'bib-btn', on: { click: insertBibliography } }, 'Insert / update bibliography');
  const panel = h('div', { class: 'side-block', id: 'cite-panel' }, h('h3', {}, 'Citations'), h('label', { class: 'field', for: 'cite-style' }, h('span', { class: 'field-label' }, 'Style'), styleSel), summary, bibBtn);

  function renderPanel(bib, count) {
    const sources = bib.entries.length;
    summary.textContent = count ? `${count} citation${count === 1 ? '' : 's'} to ${sources} source${sources === 1 ? '' : 's'}.` : 'No citations yet. Use Cite in the toolbar.';
    if (bib.missing.length) summary.append(h('span', { class: 'error-text' }, ` ${bib.missing.length} cite${bib.missing.length === 1 ? 's a' : ' '} deleted reference${bib.missing.length === 1 ? '' : 's'}.`));
  }

  const citeBtn = h('button', { type: 'button', class: 'tb-btn tb-text', id: 'cite-btn', title: 'Insert a citation from your references', on: { mousedown: (e) => (e.preventDefault(), saveRange()), click: openPicker } }, 'Cite');

  return { citeBtn, panel, refresh };
}
