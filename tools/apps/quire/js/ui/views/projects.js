/** Projects list and project detail (documents + project context). */
import { h, icon } from '../../core/dom.js';
import { href } from '../../core/router.js';
import { relativeTime } from '../../core/util.js';
import { pageHeader, docRow, emptyState, menuButton } from '../components.js';
import { documentMenuItems } from '../docActions.js';
import { formDialog, confirmDialog, toast } from '../shell.js';
import { universalInput } from './home.js';

const projectFields = (p = {}) => [
  { name: 'name', label: 'Name', value: p.name, required: true, placeholder: 'e.g. Neural imaging fellowship' },
  { name: 'description', label: 'Description', type: 'textarea', value: p.description, placeholder: 'What is this project about?' },
  {
    name: 'instructions',
    label: 'Project instructions',
    type: 'textarea',
    rows: 4,
    value: p.instructions,
    placeholder: 'Terminology, audience, requirements, decisions…',
    hint: 'Stored with the project now. Once AI is connected (Phase 2), these are supplied automatically when you work on any document in this project.',
  },
];

export async function newProject(repo) {
  const r = await formDialog({ title: 'New project', fields: projectFields(), confirmLabel: 'Create project' });
  if (!r) return null;
  return repo.projects.create(r);
}

export async function renderList({ el, repo, go, query }) {
  const [projects, docs] = await Promise.all([repo.projects.list(), repo.documents.list()]);
  const create = async () => {
    try {
      const p = await newProject(repo);
      if (p) go(`/projects/${p.id}`);
    } catch (err) {
      toast(err.message, { kind: 'error' });
    }
  };

  el.replaceChildren(
    h(
      'div',
      { class: 'page' },
      pageHeader('Projects', {
        subtitle: 'A project keeps related documents and shared context together.',
        actions: [h('button', { class: 'btn btn-primary', id: 'new-project', on: { click: create } }, 'New project')],
      }),
      projects.length
        ? h(
            'ul',
            { class: 'card-grid' },
            projects.map((p) => {
              const n = docs.filter((d) => d.projectId === p.id).length;
              return h(
                'li',
                {},
                h(
                  'a',
                  { class: 'card', href: href(`/projects/${p.id}`) },
                  h('span', { class: 'card-icon' }, icon('projects', 20)),
                  h('strong', { class: 'card-title' }, p.name),
                  p.description ? h('span', { class: 'muted small clamp-2' }, p.description) : null,
                  h('span', { class: 'muted small' }, `${n} document${n === 1 ? '' : 's'} · updated ${relativeTime(p.updatedAt)}`),
                ),
              );
            }),
          )
        : emptyState('No projects yet', 'Create a project for a thesis, an application, a grant — anything with several related documents.', h('button', { class: 'btn btn-primary', on: { click: create } }, 'Create a project')),
    ),
  );
  if (query.new === '1') create();
}

export async function renderDetail({ el, repo, params, go }) {
  const project = await repo.projects.get(params.id);
  if (!project) {
    el.replaceChildren(h('div', { class: 'page' }, emptyState('Project not found', 'It may have been deleted.', h('a', { class: 'btn btn-secondary', href: '#/projects' }, 'Back to projects'))));
    return;
  }

  const list = h('ul', { class: 'doc-list' });
  async function refreshDocs() {
    const [docs, projects] = await Promise.all([repo.projects.documentsIn(project.id), repo.projects.list()]);
    list.replaceChildren(
      ...(docs.length
        ? docs.map((d) => docRow(d, { actions: menuButton(`Actions for ${d.title}`, documentMenuItems(d, { repo, projects, onChanged: refreshDocs, go })) }))
        : [emptyState('No documents in this project yet', 'Create one below, or move an existing document here from its menu.')]),
    );
  }

  const edit = async () => {
    const r = await formDialog({ title: 'Edit project', fields: projectFields(project), confirmLabel: 'Save' });
    if (!r) return;
    if (!r.name.trim()) return toast('A project needs a name', { kind: 'error' });
    await repo.projects.update(project.id, { ...r, name: r.name.trim() });
    toast('Project saved', { kind: 'success' });
    renderDetail({ el, repo, params, go });
  };
  const remove = async () => {
    const ok = await confirmDialog({
      title: 'Delete this project?',
      description: 'The project and its instructions will be deleted. Its documents are kept and become unassigned.',
      confirmLabel: 'Delete project',
      danger: true,
    });
    if (!ok) return;
    await repo.projects.remove(project.id);
    toast('Project deleted', { kind: 'success' });
    go('/projects');
  };

  el.replaceChildren(
    h(
      'div',
      { class: 'page' },
      pageHeader(project.name, {
        back: { href: '#/projects', label: 'Projects' },
        subtitle: project.description || null,
        actions: [h('button', { class: 'btn btn-secondary', on: { click: edit } }, 'Edit'), menuButton('Project actions', [{ label: 'Delete project…', danger: true, onSelect: remove }])],
      }),
      h(
        'div',
        { class: 'project-layout' },
        h(
          'div',
          {},
          h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', {}, 'New document in this project')), universalInput({ go, projectId: project.id })),
          h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', {}, 'Documents')), list),
        ),
        h(
          'aside',
          { class: 'panel project-context' },
          h('div', { class: 'panel-head' }, h('h2', {}, 'Project context')),
          project.instructions ? h('p', { class: 'prewrap' }, project.instructions) : h('p', { class: 'muted' }, 'No instructions yet. Add terminology, audience, requirements or decisions that apply to every document here.'),
          h('button', { class: 'btn btn-ghost btn-sm', on: { click: edit } }, project.instructions ? 'Edit instructions' : 'Add instructions'),
          h('p', { class: 'method-note small' }, 'Used by AI features once they are connected (Phase 2).'),
        ),
      ),
    ),
  );
  await refreshDocs();
}
