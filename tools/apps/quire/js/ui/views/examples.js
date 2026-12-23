/**
 * Example documents: add real examples with their source and licence, see
 * their structure, compare several of one type, and build your own template.
 */
import { h } from '../../core/dom.js';
import { href } from '../../core/router.js';
import { DOCUMENT_TYPES, getDocumentType, setUserTemplates } from '../../data/documentTypes.js';
import { analyseExample, aggregateExamples, sectionsFromRows } from '../../domain/exampleAnalysis.js';
import { interpretRequest } from '../../domain/intent.js';
import { htmlToText } from '../../core/util.js';
import { pageHeader, emptyState, menuButton } from '../components.js';
import { formDialog, confirmDialog, toast } from '../shell.js';
import { pickFile, parseWithFeedback } from '../importFlow.js';

export const LICENCES = [
  'CC BY 4.0',
  'CC BY-SA 4.0',
  'CC BY-NC 4.0',
  'CC0 / public domain',
  'Government publication (public)',
  'Used with the author’s permission',
  'My own document',
  'All rights reserved: private reference only',
  'Unknown: check before sharing',
];

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

async function addExample({ repo, go, typeId }) {
  const file = await pickFile();
  if (!file) return;
  const result = await parseWithFeedback(file);
  if (!result) return;
  const guess = typeId || (() => {
    const g = interpretRequest(`${result.title}. ${htmlToText(result.html).slice(0, 400)}`);
    return g.primary && g.confidence !== 'low' ? g.primary.id : DOCUMENT_TYPES[0].id;
  })();
  const r = await formDialog({
    title: 'Add example',
    description: ['Record where this example came from. Quire keeps it with the example and with any template you build from it.', ...result.warnings].join(' '),
    fields: [
      { name: 'title', label: 'Title', value: result.title, required: true },
      { name: 'typeId', label: 'What kind of document is it?', type: 'select', value: guess, options: DOCUMENT_TYPES.map((t) => ({ value: t.id, label: t.name })) },
      { name: 'url', label: 'Source URL', placeholder: 'https://…' },
      { name: 'author', label: 'Author or organisation' },
      { name: 'license', label: 'Licence / permission', type: 'select', value: 'Unknown: check before sharing', options: LICENCES.map((l) => ({ value: l, label: l })) },
      { name: 'accessedAt', label: 'Date accessed', value: today() },
      { name: 'permittedUse', label: 'Permitted use / notes', type: 'textarea', rows: 2, placeholder: 'e.g. Structure study only; don’t reuse text.' },
    ],
    confirmLabel: 'Add example',
  });
  if (!r) return;
  const ex = await repo.examples.create({
    title: r.title.trim(),
    typeId: r.typeId,
    contentHtml: result.html,
    source: { url: r.url.trim(), author: r.author.trim(), license: r.license, accessedAt: r.accessedAt.trim(), permittedUse: r.permittedUse.trim(), fileName: file.name, format: result.format },
  });
  toast('Example added', { kind: 'success' });
  go(`/examples/${ex.id}`);
}

export async function renderList({ el, repo, go, query }) {
  const all = await repo.examples.list();
  const typeId = query.type && getDocumentType(query.type) ? query.type : '';
  const typeSel = h('select', { class: 'input', id: 'ex-type', 'aria-label': 'Document type' }, h('option', { value: '' }, 'All document types'), DOCUMENT_TYPES.map((t) => h('option', { value: t.id }, `${t.name} (${all.filter((e) => e.typeId === t.id).length})`)));
  typeSel.value = typeId;
  typeSel.addEventListener('change', () => go(href('/examples', { type: typeSel.value }).slice(1)));
  const shown = typeId ? all.filter((e) => e.typeId === typeId) : all;

  el.replaceChildren(
    h(
      'div',
      { class: 'page' },
      pageHeader('Examples', {
        back: { href: '#/templates', label: 'Templates' },
        subtitle: 'Real documents you’ve collected. Quire maps their structure so you can see what successful versions have in common, and build your own template from them.',
        actions: [h('button', { class: 'btn btn-primary', id: 'add-example', on: { click: () => addExample({ repo, go, typeId }) } }, 'Add example file…')],
      }),
      h('div', { class: 'filters' }, typeSel),
      typeId ? await analysisPanel({ repo, go, type: getDocumentType(typeId), examples: shown }) : null,
      shown.length
        ? h(
            'ul',
            { class: 'doc-list panel', id: 'example-list' },
            shown.map((e) =>
              h(
                'li',
                { class: 'doc-row' },
                h(
                  'a',
                  { class: 'doc-row-main', href: href(`/examples/${e.id}`) },
                  h('span', { class: 'doc-row-title' }, e.title),
                  h(
                    'span',
                    { class: 'doc-row-meta' },
                    h('span', { class: 'badge' }, getDocumentType(e.typeId)?.name || e.typeId),
                    h('span', { class: 'meta-item' }, `${e.wordCount} words`),
                    h('span', { class: 'meta-item' }, e.source?.license || 'No licence recorded'),
                  ),
                ),
              ),
            ),
          )
        : emptyState(
            typeId ? 'No examples of this type yet' : 'No examples yet',
            'Add strong real examples, such as a funded proposal, a published paper or a successful personal statement, with their source and licence. Use only documents you’re allowed to keep.',
          ),
      !typeId && all.length ? h('p', { class: 'muted small' }, 'Choose a document type above to compare its examples and build a template.') : null,
    ),
  );
}

async function analysisPanel({ repo, go, type, examples }) {
  if (!examples.length) return null;
  const agg = aggregateExamples(examples, type);
  const nameInput = h('input', { class: 'input', id: 'tpl-name', value: `${type.name} (from my examples)` });
  nameInput.value = `${type.name} (from my examples)`;
  const rowsUi = agg.rows.map((r) => {
    const include = h('input', { type: 'checkbox', checked: r.share >= 0.5 || r.templateRequired === true, 'aria-label': `Include ${r.title}` });
    const required = h('input', { type: 'checkbox', checked: r.templateRequired === true, 'aria-label': `${r.title} is required` });
    const title = h('input', { class: 'input input-sm', value: r.title, 'aria-label': 'Section heading' });
    title.value = r.title;
    return { r, include, required, title };
  });
  const save = async () => {
    const chosen = rowsUi.filter((x) => x.include.checked);
    if (!chosen.length) return toast('Include at least one section.', { kind: 'error' });
    const sections = sectionsFromRows(
      chosen.map((x) => ({ ...x.r, title: x.title.value.trim() || x.r.title, required: x.required.checked })),
      type,
      agg.total,
    );
    const now = new Date().toISOString();
    const tpl = await repo.userTemplates.create({
      name: nameInput.value.trim() || `${type.name} (mine)`,
      baseTypeId: type.id,
      sections,
      provenance: {
        version: '1.0.0',
        createdAt: now.slice(0, 10),
        lastReviewedAt: now.slice(0, 10),
        kind: 'user',
        sources: examples.map((e) => ({ exampleId: e.id, title: e.title, url: e.source?.url || '', license: e.source?.license || '' })),
        evidence: `Built by you from ${agg.total} example${agg.total === 1 ? '' : 's'} you added, starting from Quire’s ${type.name.toLowerCase()} template. Which sections are required was your decision; frequency in examples is shown in each section’s guidance.`,
      },
    });
    setUserTemplates(await repo.userTemplates.list()); // register before navigating to it
    toast('Template saved. It’s now available when you create documents.', { kind: 'success', timeout: 3500 });
    go(`/templates/user-${tpl.id}`);
  };

  return h(
    'section',
    { class: 'panel', id: 'analysis' },
    h('div', { class: 'panel-head' }, h('h2', {}, `What ${agg.total} ${type.name.toLowerCase()} example${agg.total === 1 ? '' : 's'} have in common`)),
    h('p', { class: 'small muted' }, 'Sections are matched by heading. “Common” isn’t the same as “required”: only you or the submission instructions decide what’s mandatory.'),
    h(
      'div',
      { class: 'table-wrap' },
      h(
        'table',
        { class: 'data-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Use'), h('th', {}, 'Section'), h('th', {}, 'Appears in'), h('th', {}, 'Avg. words'), h('th', {}, 'Quire template'), h('th', {}, 'Required'))),
        h(
          'tbody',
          {},
          rowsUi.map(({ r, include, required, title }) =>
            h(
              'tr',
              {},
              h('td', {}, include),
              h('td', {}, title),
              h('td', {}, h('span', { class: 'freq' }, h('span', { class: 'freq-bar', style: { width: `${Math.round(r.share * 100)}%` } })), ` ${r.count}/${agg.total}`),
              h('td', {}, String(r.avgWords)),
              h('td', { class: 'small' }, r.templateKey ? (r.templateRequired ? 'Required' : 'Optional') : h('span', { class: 'muted' }, 'Not in template')),
              h('td', {}, required),
            ),
          ),
        ),
      ),
    ),
    h('div', { class: 'build-row' }, h('label', { class: 'field', for: 'tpl-name' }, h('span', { class: 'field-label' }, 'Template name'), nameInput), h('button', { class: 'btn btn-primary', id: 'save-template', on: { click: save } }, 'Save as my template')),
  );
}

export async function renderDetail({ el, repo, params, go }) {
  const ex = await repo.examples.get(params.id);
  if (!ex) {
    el.replaceChildren(h('div', { class: 'page' }, emptyState('Example not found', null, h('a', { class: 'btn btn-secondary', href: '#/examples' }, 'Back to examples'))));
    return;
  }
  const type = getDocumentType(ex.typeId);
  const a = analyseExample(ex.contentHtml, type);
  const src = ex.source || {};
  const remove = async () => {
    if (!(await confirmDialog({ title: 'Delete this example?', description: 'Templates you already built from it keep their record of the source.', confirmLabel: 'Delete', danger: true }))) return;
    await repo.examples.remove(ex.id);
    go(href('/examples', { type: ex.typeId }).slice(1));
  };
  const edit = async () => {
    const r = await formDialog({
      title: 'Edit example details',
      fields: [
        { name: 'title', label: 'Title', value: ex.title, required: true },
        { name: 'typeId', label: 'Document type', type: 'select', value: ex.typeId, options: DOCUMENT_TYPES.map((t) => ({ value: t.id, label: t.name })) },
        { name: 'url', label: 'Source URL', value: src.url || '' },
        { name: 'author', label: 'Author or organisation', value: src.author || '' },
        { name: 'license', label: 'Licence / permission', type: 'select', value: src.license || LICENCES.at(-1), options: LICENCES.map((l) => ({ value: l, label: l })) },
        { name: 'accessedAt', label: 'Date accessed', value: src.accessedAt || '' },
        { name: 'permittedUse', label: 'Permitted use / notes', type: 'textarea', rows: 2, value: src.permittedUse || '' },
      ],
    });
    if (!r) return;
    await repo.examples.update(ex.id, { title: r.title.trim(), typeId: r.typeId, source: { ...src, url: r.url.trim(), author: r.author.trim(), license: r.license, accessedAt: r.accessedAt.trim(), permittedUse: r.permittedUse.trim() } });
    renderDetail({ el, repo, params, go });
  };

  el.replaceChildren(
    h(
      'div',
      { class: 'page' },
      pageHeader(ex.title, {
        back: { href: href('/examples', { type: ex.typeId }), label: `${type?.name || 'All'} examples` },
        subtitle: `${type?.name || ex.typeId} · ${ex.wordCount} words · ${a.sections.length} sections`,
        actions: [h('button', { class: 'btn btn-secondary', on: { click: edit } }, 'Edit details'), menuButton('Example actions', [{ label: 'Delete example…', danger: true, onSelect: remove }])],
      }),
      h(
        'div',
        { class: 'template-layout' },
        h(
          'div',
          { class: 'stack' },
          h(
            'section',
            { class: 'panel' },
            h('h2', {}, `Compared with Quire’s ${type?.name.toLowerCase() || ''} template`),
            !a.hasStructure
              ? h('p', { class: 'muted' }, 'No section headings were found in this file, so its structure can’t be mapped. PDFs without clear headings often import this way.')
              : h(
                  'ul',
                  { class: 'compare-list' },
                  a.comparison.map((c) =>
                    h(
                      'li',
                      { class: c.match ? 'state-written' : 'state-missing' },
                      h('span', { class: 'dot' }),
                      h('span', { class: 'cl-title' }, c.section.title, c.section.required ? '' : h('span', { class: 'muted' }, ' · optional')),
                      h('span', { class: 'small muted' }, c.match ? `“${c.match.title}”, ${c.match.words} words` : 'Not in this example'),
                    ),
                  ),
                ),
            a.extra.length ? h('div', {}, h('h3', {}, 'Sections not in the template'), h('ul', { class: 'bullets' }, a.extra.map((s) => h('li', {}, `${s.title} (${s.words} words)`)))) : null,
          ),
          h('details', { class: 'panel' }, h('summary', {}, 'Read the example'), h('div', { class: 'example-content doc-surface', html: ex.contentHtml })),
        ),
        h(
          'section',
          { class: 'panel provenance' },
          h('h3', {}, 'Source'),
          h(
            'dl',
            { class: 'facts' },
            h('dt', {}, 'Licence'),
            h('dd', {}, src.license || 'Not recorded'),
            h('dt', {}, 'Author'),
            h('dd', {}, src.author || 'Not recorded'),
            h('dt', {}, 'URL'),
            h('dd', {}, src.url ? h('a', { class: 'link', href: src.url, target: '_blank', rel: 'noopener' }, src.url) : 'Not recorded'),
            h('dt', {}, 'Accessed'),
            h('dd', {}, src.accessedAt || 'Not recorded'),
            h('dt', {}, 'File'),
            h('dd', {}, src.fileName || '—'),
          ),
          src.permittedUse ? h('p', { class: 'small' }, src.permittedUse) : null,
          h('p', { class: 'small muted' }, 'Examples stay private to you. Quire uses them for structure only and never copies their text into your documents.'),
        ),
      ),
    ),
  );
}
