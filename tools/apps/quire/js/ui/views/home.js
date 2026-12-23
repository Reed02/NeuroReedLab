/** Home dashboard: universal input first, then real, data-derived shortcuts. */
import { h, icon } from '../../core/dom.js';
import { href } from '../../core/router.js';
import { relativeTime } from '../../core/util.js';
import { getDocumentType } from '../../data/documentTypes.js';
import { checkCompleteness } from '../../domain/documents.js';
import { docRow, emptyState } from '../components.js';
import { createSample } from '../../domain/sample.js';

const EXAMPLES = [
  'A research proposal about a low-cost, non-invasive neural imaging system',
  'A cover letter for a lab technician position',
  'A letter to my landlord about a broken heater',
  'An executive summary of our quarterly results for the board',
];

export function universalInput({ go, initial = '', autofocus = false, projectId } = {}) {
  const input = h('textarea', {
    class: 'universal-input',
    id: 'universal-input',
    rows: 2,
    placeholder: 'Describe what you need to write…',
    'aria-label': 'What would you like to work on?',
  });
  input.value = initial;
  const submit = () => {
    const q = input.value.trim();
    if (!q) return input.focus();
    go(href('/create', { q, project: projectId }).slice(1));
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  });
  const autoSize = () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 220)}px`;
  };
  input.addEventListener('input', autoSize);
  if (autofocus) queueMicrotask(() => input.focus());

  return h(
    'form',
    { class: 'universal', on: { submit: (e) => (e.preventDefault(), submit()) } },
    h('label', { class: 'universal-label', for: 'universal-input' }, 'What would you like to work on?'),
    h('div', { class: 'universal-box' }, input, h('button', { class: 'btn btn-primary universal-go', type: 'submit', 'aria-label': 'Start' }, 'Start', icon('arrow', 16))),
    h(
      'div',
      { class: 'examples' },
      h('span', { class: 'muted small' }, 'Try:'),
      EXAMPLES.map((ex) =>
        h('button', { type: 'button', class: 'chip', on: { click: () => ((input.value = ex), autoSize(), input.focus()) } }, ex),
      ),
    ),
  );
}

/** Suggestions computed from the user's own documents — nothing hardcoded. */
function nextActions(docs) {
  const actions = [];
  for (const d of docs.slice(0, 8)) {
    const type = getDocumentType(d.typeId);
    if (!type) continue;
    const c = checkCompleteness(type, d.contentHtml);
    if (c.incompleteRequired.length) {
      actions.push({
        doc: d,
        text: `${c.incompleteRequired.length} required section${c.incompleteRequired.length > 1 ? 's' : ''} still to write`,
        detail: c.incompleteRequired.slice(0, 3).map((r) => r.section.title).join(', '),
      });
    }
    if (actions.length >= 3) break;
  }
  return actions;
}

export async function render({ el, repo, go }) {
  const [docs, projects, settings] = await Promise.all([repo.documents.list(), repo.projects.list(), repo.settings.get()]);
  const projectName = (id) => projects.find((p) => p.id === id)?.name;
  const recent = [...docs].sort((a, b) => (b.lastOpenedAt || b.updatedAt).localeCompare(a.lastOpenedAt || a.updatedAt)).slice(0, 5);
  const actions = nextActions(docs);
  const showWelcome = !docs.length && !projects.length && !welcomeDismissed();
  const recentTemplates = settings.recentTemplates.map((r) => ({ ...r, type: getDocumentType(r.typeId) })).filter((r) => r.type).slice(0, 4);

  el.replaceChildren(
    h(
      'div',
      { class: 'page page-home' },
      h('section', { class: 'hero' }, universalInput({ go, autofocus: !showWelcome })),
      showWelcome ? welcomePanel({ repo, go, el }) : null,
      h(
        'div',
        { class: 'home-grid' },
        h(
          'section',
          { class: 'panel span-2' },
          h('div', { class: 'panel-head' }, h('h2', {}, 'Recent documents'), h('a', { class: 'link', href: '#/documents' }, 'All documents')),
          recent.length
            ? h('ul', { class: 'doc-list' }, recent.map((d) => docRow(d, { projectName: projectName(d.projectId) })))
            : emptyState('No documents yet', 'Describe what you need above, or start from a template.', h('a', { class: 'btn btn-secondary', href: '#/templates' }, 'Browse templates')),
        ),
        h(
          'section',
          { class: 'panel' },
          h('div', { class: 'panel-head' }, h('h2', {}, 'Suggested next')),
          actions.length
            ? h(
                'ul',
                { class: 'action-list' },
                actions.map((a) =>
                  h(
                    'li',
                    {},
                    h('a', { href: href(`/doc/${a.doc.id}`), class: 'action-item' }, h('strong', {}, a.doc.title), h('span', {}, a.text), h('span', { class: 'muted small' }, a.detail)),
                  ),
                ),
              )
            : h('p', { class: 'muted' }, docs.length ? 'Every required section in your recent documents has content.' : 'Suggestions appear here once you have documents in progress.'),
        ),
        h(
          'section',
          { class: 'panel' },
          h('div', { class: 'panel-head' }, h('h2', {}, 'Active projects'), h('a', { class: 'link', href: '#/projects' }, 'All projects')),
          projects.length
            ? h(
                'ul',
                { class: 'mini-list' },
                projects.slice(0, 5).map((p) =>
                  h(
                    'li',
                    {},
                    h('a', { href: href(`/projects/${p.id}`) }, icon('projects', 16), h('span', {}, p.name), h('span', { class: 'muted small' }, `${docs.filter((d) => d.projectId === p.id).length} docs`)),
                  ),
                ),
              )
            : h('p', { class: 'muted' }, 'Group related documents, notes and instructions into a project.', ' ', h('a', { class: 'link', href: '#/projects?new=1' }, 'Create one')),
        ),
        h(
          'section',
          { class: 'panel' },
          h('div', { class: 'panel-head' }, h('h2', {}, 'Recently used templates'), h('a', { class: 'link', href: '#/templates' }, 'Template library')),
          recentTemplates.length
            ? h(
                'ul',
                { class: 'mini-list' },
                recentTemplates.map((r) =>
                  h('li', {}, h('a', { href: href(`/templates/${r.type.id}`) }, icon('templates', 16), h('span', {}, r.type.name), h('span', { class: 'muted small' }, relativeTime(r.usedAt)))),
                ),
              )
            : h('p', { class: 'muted' }, 'Templates you use will appear here.'),
        ),
      ),
    ),
  );
}

// ---------- First visit ----------
const WELCOME_KEY = 'quire:welcome-dismissed';
const welcomeDismissed = () => {
  try {
    return localStorage.getItem(WELCOME_KEY) === '1';
  } catch {
    return false;
  }
};
const dismissWelcome = () => {
  try {
    localStorage.setItem(WELCOME_KEY, '1');
  } catch {
    /* ignore */
  }
};

function welcomePanel({ repo, go, el }) {
  const sample = async () => {
    dismissWelcome();
    const { doc } = await createSample(repo);
    go(`/doc/${doc.id}`);
  };
  return h(
    'section',
    { class: 'panel welcome', id: 'welcome' },
    h('div', { class: 'panel-head' }, h('h2', {}, 'Welcome to Quire'), h('button', { class: 'link-btn', type: 'button', id: 'welcome-dismiss', on: { click: () => (dismissWelcome(), el.querySelector('#welcome')?.remove()) } }, 'Dismiss')),
    h(
      'ul',
      { class: 'welcome-list' },
      h('li', {}, h('strong', {}, 'Describe what you need above. '), 'Quire suggests a format and sets up its sections, with guidance for each one.'),
      h('li', {}, h('strong', {}, 'Your work stays in this browser. '), 'No account needed. Use Settings → Export backup to keep a copy.'),
      h('li', {}, h('strong', {}, 'Optional writing help. '), 'Add a free Gemini key in ', h('a', { class: 'link', href: '#/settings' }, 'Settings'), ' to refine wording or get unstuck. It never writes for you.'),
      h('li', {}, h('strong', {}, 'Install it like an app. '), 'In Chrome or Edge, use the install icon in the address bar; in Safari, File → Add to Dock.'),
    ),
    h('div', { class: 'button-row' }, h('button', { class: 'btn btn-primary', id: 'open-sample', type: 'button', on: { click: sample } }, 'Open a sample document'), h('a', { class: 'btn btn-secondary', href: '#/templates' }, 'Browse templates')),
  );
}
