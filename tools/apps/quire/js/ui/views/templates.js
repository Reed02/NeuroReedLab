/** Template library and template detail (structure, conventions, provenance). */
import { h, icon } from '../../core/dom.js';
import { href } from '../../core/router.js';
import { DOCUMENT_TYPES, FAMILIES, getDocumentType, getUserTypes, setUserTemplates } from '../../data/documentTypes.js';
import { pageHeader, emptyState, familyName, menuButton } from '../components.js';
import { confirmDialog } from '../shell.js';

export function renderList({ el }) {
  const byFamily = [{ id: 'user', name: 'Your templates', types: getUserTypes() }, ...FAMILIES.map((f) => ({ ...f, types: DOCUMENT_TYPES.filter((t) => t.familyId === f.id) }))].filter((f) => f.types.length);
  const filter = h('input', { type: 'search', class: 'input', placeholder: 'Filter templates', 'aria-label': 'Filter templates' });
  const body = h('div', {});

  const draw = () => {
    const q = filter.value.trim().toLowerCase();
    const groups = byFamily
      .map((f) => ({ ...f, types: f.types.filter((t) => !q || `${t.name} ${t.description} ${t.useCases.join(' ')}`.toLowerCase().includes(q)) }))
      .filter((f) => f.types.length);
    body.replaceChildren(
      ...(groups.length
        ? groups.map((f) =>
            h(
              'section',
              { class: 'family-group' },
              h('h2', { class: 'family-title' }, f.name),
              h(
                'ul',
                { class: 'card-grid' },
                f.types.map((t) =>
                  h(
                    'li',
                    {},
                    h(
                      'a',
                      { class: 'card', href: href(`/templates/${t.id}`), dataset: { templateId: t.id } },
                      h('span', { class: 'card-icon' }, icon('documents', 20)),
                      h('strong', { class: 'card-title' }, t.name),
                      h('span', { class: 'muted small clamp-2' }, t.description),
                      h('span', { class: 'muted small' }, `${t.template.sections.length} sections · ${t.template.variant}`),
                    ),
                  ),
                ),
              ),
            ),
          )
        : [emptyState('No templates match', 'Try another word.')]),
    );
  };
  filter.addEventListener('input', draw);
  draw();

  el.replaceChildren(
    h(
      'div',
      { class: 'page' },
      pageHeader('Templates', {
        subtitle: `${DOCUMENT_TYPES.length} starter templates. The taxonomy has ${FAMILIES.length} families; templates for the rest are added in later phases.`,
        actions: [h('a', { class: 'btn btn-secondary', id: 'examples-link', href: '#/examples' }, 'Examples & build your own'), h('a', { class: 'btn btn-secondary', href: '#/create?type=blank' }, 'Blank document')],
      }),
      h('div', { class: 'filters' }, filter),
      body,
    ),
  );
}

const list = (items) => h('ul', { class: 'bullets' }, items.map((i) => h('li', {}, i)));

export async function renderDetail({ el, params, repo, go }) {
  const t = getDocumentType(params.id);
  if (!t) {
    el.replaceChildren(h('div', { class: 'page' }, emptyState('Template not found', null, h('a', { class: 'btn btn-secondary', href: '#/templates' }, 'Back to templates'))));
    return;
  }
  const p = t.template.provenance;
  el.replaceChildren(
    h(
      'div',
      { class: 'page' },
      pageHeader(t.name, {
        back: { href: '#/templates', label: 'Templates' },
        subtitle: t.description,
        actions: [
          t.userTemplate
            ? menuButton('Template actions', [
                {
                  label: 'Delete this template…',
                  danger: true,
                  onSelect: async () => {
                    if (!(await confirmDialog({ title: 'Delete this template?', description: 'Documents already created from it keep their content but lose its checklist.', confirmLabel: 'Delete', danger: true }))) return;
                    await repo.userTemplates.remove(t.userTemplate.id);
                    setUserTemplates(await repo.userTemplates.list());
                    go('/templates');
                  },
                },
              ])
            : h('a', { class: 'btn btn-secondary', href: href('/examples', { type: t.id }) }, 'Examples'),
          h('a', { class: 'btn btn-primary', id: 'use-template', href: href('/create', { type: t.id }) }, 'Use this template'),
        ],
      }),
      h(
        'div',
        { class: 'template-layout' },
        h(
          'section',
          { class: 'panel' },
          h('div', { class: 'panel-head' }, h('h2', {}, `Structure · ${t.template.variant}`)),
          h(
            'ol',
            { class: 'section-list' },
            t.template.sections.map((sec) =>
              h(
                'li',
                {},
                h('div', { class: 'section-list-head' }, h('strong', {}, sec.title), h('span', { class: ['badge', sec.required ? 'badge-accent' : 'badge-muted'] }, sec.required ? 'Required' : 'Optional')),
                h('p', { class: 'muted small' }, sec.guidance),
                sec.questions.length ? h('ul', { class: 'questions small' }, sec.questions.map((q) => h('li', {}, q))) : null,
              ),
            ),
          ),
        ),
        h(
          'div',
          { class: 'stack' },
          h(
            'section',
            { class: 'panel' },
            h('h3', {}, 'About'),
            h('dl', { class: 'facts' }, h('dt', {}, 'Family'), h('dd', {}, familyName(t.familyId)), h('dt', {}, 'Purpose'), h('dd', {}, t.purpose), h('dt', {}, 'Audience'), h('dd', {}, t.audience), h('dt', {}, 'Common uses'), h('dd', {}, t.useCases.join(', '))),
          ),
          h('section', { class: 'panel' }, h('h3', {}, 'Formatting conventions'), list(t.template.formatting)),
          h('section', { class: 'panel' }, h('h3', {}, 'Common mistakes'), list(t.commonMistakes)),
          h('section', { class: 'panel' }, h('h3', {}, 'What good looks like'), list(t.qualityCriteria)),
          h(
            'section',
            { class: 'panel provenance' },
            h('h3', {}, 'Provenance'),
            h('dl', { class: 'facts' }, h('dt', {}, 'Version'), h('dd', {}, p.version), h('dt', {}, 'Created'), h('dd', {}, p.createdAt), h('dt', {}, 'Last reviewed'), h('dd', {}, p.lastReviewedAt), h('dt', {}, 'Kind'), h('dd', {}, { generic: 'Generic starter', user: 'Built by you', institution: 'Institution-specific' }[p.kind] || p.kind)),
            h('p', { class: 'small' }, p.evidence),
            p.sources?.length
              ? h('div', {}, h('h3', {}, 'Built from'), h('ul', { class: 'bullets small' }, p.sources.map((src) => h('li', {}, src.exampleId ? h('a', { class: 'link', href: href(`/examples/${src.exampleId}`) }, src.title) : src.title, src.license ? ` (${src.license})` : ''))))
              : null,
          ),
        ),
      ),
    ),
  );
}
