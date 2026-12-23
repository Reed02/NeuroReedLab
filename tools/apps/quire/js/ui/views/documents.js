/** Document library: search, filter, and manage every document. */
import { h } from '../../core/dom.js';
import { debounce } from '../../core/util.js';
import { DOCUMENT_TYPES } from '../../data/documentTypes.js';
import { pageHeader, docRow, emptyState, menuButton } from '../components.js';
import { documentMenuItems } from '../docActions.js';
import { importDocument } from '../importFlow.js';

export async function render({ el, repo, go, query }) {
  const state = { q: query.q || '', type: '', project: query.project || '', archived: false };

  const search = h('input', { type: 'search', class: 'input', id: 'doc-search', placeholder: 'Search titles, text and tags', 'aria-label': 'Search documents' });
  search.value = state.q;
  const typeSel = h('select', { class: 'input', 'aria-label': 'Filter by type' }, h('option', { value: '' }, 'All types'), DOCUMENT_TYPES.map((t) => h('option', { value: t.id }, t.name)), h('option', { value: 'blank' }, 'Blank document'));
  const projectSel = h('select', { class: 'input', 'aria-label': 'Filter by project' });
  const archivedBox = h('input', { type: 'checkbox', id: 'show-archived' });
  const list = h('ul', { class: 'doc-list', id: 'doc-list' });
  const count = h('p', { class: 'muted small' });

  async function refresh() {
    const projects = await repo.projects.list({ includeArchived: true });
    const current = projectSel.value || state.project;
    projectSel.replaceChildren(h('option', { value: '' }, 'All projects'), h('option', { value: '__none' }, 'No project'), projects.map((p) => h('option', { value: p.id }, p.name)));
    projectSel.value = current;

    let docs = await repo.documents.search(search.value, { includeArchived: archivedBox.checked });
    if (typeSel.value) docs = docs.filter((d) => d.typeId === typeSel.value);
    if (projectSel.value === '__none') docs = docs.filter((d) => !d.projectId);
    else if (projectSel.value) docs = docs.filter((d) => d.projectId === projectSel.value);

    const name = (id) => projects.find((p) => p.id === id)?.name;
    count.textContent = `${docs.length} document${docs.length === 1 ? '' : 's'}`;
    const total = (await repo.documents.list({ includeArchived: true })).length;
    if (!docs.length) {
      list.replaceChildren(
        total
          ? emptyState('No matching documents', 'Try a different search or filter.')
          : emptyState('Your library is empty', 'Documents you create appear here.', h('a', { class: 'btn btn-primary', href: '#/create' }, 'Create a document')),
      );
      return;
    }
    list.replaceChildren(
      ...docs.map((d) => docRow(d, { projectName: name(d.projectId), actions: menuButton(`Actions for ${d.title}`, documentMenuItems(d, { repo, projects, onChanged: refresh, go })) })),
    );
  }

  search.addEventListener('input', debounce(refresh, 150));
  [typeSel, projectSel, archivedBox].forEach((c) => c.addEventListener('change', refresh));

  el.replaceChildren(
    h(
      'div',
      { class: 'page' },
      pageHeader('Documents', { actions: [h('button', { class: 'btn btn-secondary', id: 'import-doc', on: { click: () => importDocument({ repo, go }) } }, 'Import file…'), h('a', { class: 'btn btn-primary', href: '#/create' }, 'New document')] }),
      h('div', { class: 'filters' }, search, typeSel, projectSel, h('label', { class: 'check', for: 'show-archived' }, archivedBox, h('span', {}, 'Show archived'))),
      count,
      list,
    ),
  );
  await refresh();
}
