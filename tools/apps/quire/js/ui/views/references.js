/** Reference manager: list, add (DOI/manual/BibTeX), verify, edit, export. */
import { h } from '../../core/dom.js';
import { debounce } from '../../core/util.js';
import { STYLES, formatEntry } from '../../domain/citations.js';
import { parseBibtex, toBibtex } from '../../domain/bibtex.js';
import { download } from '../../domain/export.js';
import { pageHeader, emptyState, menuButton } from '../components.js';
import { confirmDialog, toast } from '../shell.js';
import { pickFile } from '../importFlow.js';
import { editReference, addByDoi, verify, verificationBadge, findDuplicate } from '../referenceDialogs.js';

export async function render({ el, repo, query }) {
  const settings = await repo.settings.get();
  const search = h('input', { type: 'search', class: 'input', id: 'ref-search', placeholder: 'Search titles, authors, tags', 'aria-label': 'Search references' });
  const projectSel = h('select', { class: 'input', id: 'ref-project', 'aria-label': 'Filter by project' });
  const styleSel = h('select', { class: 'input', id: 'ref-style', 'aria-label': 'Citation style' }, STYLES.map((s) => h('option', { value: s.id }, s.name)));
  styleSel.value = settings.citationStyle || 'apa';
  const list = h('ul', { class: 'ref-list', id: 'ref-list' });
  const count = h('p', { class: 'muted small' });

  async function refresh() {
    const [refs, projects] = await Promise.all([repo.references.list(), repo.projects.list()]);
    const keep = projectSel.value || query.project || '';
    projectSel.replaceChildren(h('option', { value: '' }, 'All projects'), h('option', { value: '__none' }, 'No project'), projects.map((p) => h('option', { value: p.id }, p.name)));
    projectSel.value = keep;
    const q = search.value.trim().toLowerCase();
    const shown = refs
      .filter((r) => (projectSel.value === '__none' ? !r.projectId : !projectSel.value || r.projectId === projectSel.value))
      .filter((r) => !q || [r.title, r.containerTitle, ...(r.authors || []).map((a) => `${a.given} ${a.family}`), ...(r.tags || [])].join(' ').toLowerCase().includes(q))
      .sort((a, b) => (a.authors?.[0]?.family || a.title).localeCompare(b.authors?.[0]?.family || b.title));
    count.textContent = `${shown.length} reference${shown.length === 1 ? '' : 's'}`;
    const pname = (id) => projects.find((p) => p.id === id)?.name;
    list.replaceChildren(
      ...(shown.length
        ? shown.map((r) =>
            h(
              'li',
              { class: 'ref-row', dataset: { refId: r.id } },
              h(
                'div',
                { class: 'ref-main' },
                h('p', { class: 'ref-entry', html: formatEntry(r, styleSel.value, 1).replace(/^\[1\]\s|^1\.\s/, '') }),
                h('div', { class: 'doc-row-meta' }, verificationBadge(r), pname(r.projectId) ? h('span', { class: 'meta-item' }, pname(r.projectId)) : null, r.tags?.length ? h('span', { class: 'meta-item' }, r.tags.join(', ')) : null),
              ),
              menuButton(`Actions for ${r.title}`, [
                { label: 'Edit…', onSelect: () => editReference({ repo, ref: r }).then((x) => x && refresh()) },
                { label: 'Verify with Crossref', onSelect: () => verify({ repo, ref: r }).then(refresh) },
                { label: 'Copy formatted reference', onSelect: () => copyText(htmlToPlain(formatEntry(r, styleSel.value, 1))) },
                r.doi ? { label: 'Open DOI', onSelect: () => window.open(`https://doi.org/${r.doi}`, '_blank', 'noopener') } : null,
                {
                  label: 'Delete…',
                  danger: true,
                  onSelect: async () => {
                    if (!(await confirmDialog({ title: 'Delete this reference?', description: `“${r.title}” will be removed. Citations to it in documents will show as missing.`, confirmLabel: 'Delete', danger: true }))) return;
                    await repo.references.remove(r.id);
                    refresh();
                  },
                },
              ].filter(Boolean)),
            ),
          )
        : [
            refs.length
              ? emptyState('No matching references')
              : emptyState('No references yet', 'Add one by DOI, search for papers in Research, or import a BibTeX file from Zotero, Mendeley or Google Scholar.'),
          ]),
    );
  }

  const currentProject = () => (projectSel.value && projectSel.value !== '__none' ? projectSel.value : null);
  const importBib = async () => {
    const file = await pickFile('.bib,.bibtex,.txt');
    if (!file) return;
    const { references, skipped } = parseBibtex(await file.text());
    const existing = await repo.references.list();
    let added = 0;
    let dupes = 0;
    for (const r of references) {
      if (findDuplicate(existing, r)) {
        dupes++;
        continue;
      }
      existing.push(await repo.references.create({ ...r, projectId: currentProject(), tags: [] }));
      added++;
    }
    toast(`Imported ${added} reference${added === 1 ? '' : 's'}${dupes ? `, skipped ${dupes} already in your library` : ''}${skipped ? `, ${skipped} without a title` : ''}. Imported references are unverified until you check them.`, { kind: 'success', timeout: 6000 });
    refresh();
  };
  const exportBib = async () => {
    const refs = await repo.references.list();
    if (!refs.length) return toast('No references to export.');
    download('quire-references.bib', toBibtex(refs), 'application/x-bibtex');
  };

  search.addEventListener('input', debounce(refresh, 150));
  projectSel.addEventListener('change', refresh);
  styleSel.addEventListener('change', refresh);

  el.replaceChildren(
    h(
      'div',
      { class: 'page' },
      pageHeader('References', {
        subtitle: 'Your library of sources. References added to a project are available to every document in it.',
        actions: [
          h('button', { class: 'btn btn-primary', id: 'add-doi', on: { click: () => addByDoi({ repo, projectId: currentProject() }).then(refresh) } }, 'Add by DOI'),
          menuButton('More ways to add', [
            { label: 'Add manually…', onSelect: () => editReference({ repo, projectId: currentProject() }).then((x) => x && refresh()) },
            { label: 'Import BibTeX file…', onSelect: importBib },
            { label: 'Export all as BibTeX', onSelect: exportBib },
          ]),
        ],
      }),
      h('div', { class: 'filters' }, search, projectSel, styleSel),
      count,
      list,
    ),
  );
  await refresh();
}

const htmlToPlain = (html) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied', { timeout: 1200 });
  } catch {
    toast('Couldn’t copy automatically. Select the text and copy it instead.', { kind: 'error' });
  }
}
