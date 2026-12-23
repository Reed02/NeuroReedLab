/**
 * Universal creation: interprets the request, recommends a document type with
 * an explanation, lets the user override it, then creates the document.
 */
import { h } from '../../core/dom.js';
import { DOCUMENT_TYPES, BLANK_TYPE, getTypeOrBlank, getUserTypes } from '../../data/documentTypes.js';
import { interpretRequest, suggestTitle } from '../../domain/intent.js';
import { buildTemplateHtml } from '../../domain/documents.js';
import { pageHeader, familyName } from '../components.js';
import { universalInput } from './home.js';
import { toast } from '../shell.js';
import { importDocument } from '../importFlow.js';

export async function render({ el, repo, query, go }) {
  const q = (query.q || '').trim();
  const projects = await repo.projects.list();
  const interp = q ? interpretRequest(q) : null;

  let selectedId = query.type || interp?.primary?.id || null;
  let titleTouched = false;

  const titleInput = h('input', { type: 'text', id: 'doc-title', class: 'input', autocomplete: 'off' });
  const projectSelect = h(
    'select',
    { id: 'doc-project', class: 'input' },
    h('option', { value: '' }, 'No project'),
    projects.map((p) => h('option', { value: p.id }, p.name)),
  );
  projectSelect.value = projects.some((p) => p.id === query.project) ? query.project : '';
  const optionalBox = h('input', { type: 'checkbox', id: 'doc-optional', checked: true });
  const createBtn = h('button', { class: 'btn btn-primary', type: 'submit', id: 'create-doc' }, 'Create document');
  titleInput.addEventListener('input', () => (titleTouched = true));

  const syncTitle = () => {
    if (titleTouched) return;
    const type = selectedId && selectedId !== 'blank' ? getTypeOrBlank(selectedId) : null;
    titleInput.value = selectedId === 'blank' ? interp?.subject || '' : suggestTitle(type, interp?.subject || '');
    if (!type && selectedId !== 'blank') titleInput.value = '';
  };

  const radios = [];
  const typeOption = (type, { reason, primary } = {}) => {
    const radio = h('input', { type: 'radio', name: 'doc-type', value: type.id, class: 'sr-only' });
    radio.checked = type.id === selectedId;
    radio.addEventListener('change', () => {
      selectedId = type.id;
      syncTitle();
      updateForm();
    });
    radios.push(radio);
    return h(
      'label',
      { class: ['type-option', primary && 'is-primary'], dataset: { typeId: type.id } },
      radio,
      h(
        'span',
        { class: 'type-option-body' },
        h('span', { class: 'type-option-head' }, h('strong', {}, type.name), primary ? h('span', { class: 'badge badge-accent' }, 'Recommended') : null),
        h('span', { class: 'muted small' }, type.description),
        reason ? h('span', { class: 'reason small' }, reason) : null,
        type.familyId ? h('span', { class: 'family small' }, familyName(type.familyId)) : null,
      ),
    );
  };

  const reasonFor = (c) => `Matched: ${c.matched.map((m) => `“${m}”`).join(', ')}`;

  let interpretationBlock = null;
  if (interp) {
    const notice =
      interp.category.id !== 'create'
        ? h(
            'div',
            { class: 'notice' },
            h('strong', {}, `This sounds like: ${interp.category.label}. `),
            'That workflow isn’t built yet (it needs the AI integration planned for Phase 2). You can still create a document below and paste your existing text into it.',
          )
        : null;

    interpretationBlock = h(
      'section',
      { class: 'panel interpretation' },
      h('div', { class: 'panel-head' }, h('h2', {}, interp.primary ? 'Recommended format' : 'No clear match')),
      notice,
      interp.primary
        ? h(
            'div',
            { class: 'type-options', role: 'radiogroup', 'aria-label': 'Document type' },
            interp.candidates.map((c, i) => typeOption(c.type, { reason: reasonFor(c), primary: i === 0 })),
          )
        : h('p', { class: 'muted' }, 'I couldn’t match that description to one of the available document types. Pick one below, or start with a blank document.'),
      h(
        'p',
        { class: 'method-note small' },
        'Matched by keyword rules on this device, not AI. ',
        interp.confidence === 'low' ? 'The match is weak, so check the alternatives. ' : '',
        'AI interpretation is planned for Phase 2.',
      ),
    );
  }

  const shown = new Set(interp?.candidates.map((c) => c.type.id) || []);
  const allTypes = h(
    'details',
    { class: 'panel all-types', open: !interp?.primary || (!!selectedId && !shown.has(selectedId)) },
    h('summary', {}, interp?.primary ? 'Choose a different document type' : 'Choose a document type'),
    h(
      'div',
      { class: 'type-options grid' },
      [...getUserTypes(), ...DOCUMENT_TYPES].filter((t) => !shown.has(t.id)).map((t) => typeOption(t)),
      typeOption(BLANK_TYPE),
    ),
  );

  const sectionSummary = h('p', { class: 'muted small', id: 'section-summary' });
  const form = h(
    'form',
    { class: 'panel create-form', on: { submit: onCreate } },
    h('div', { class: 'panel-head' }, h('h2', {}, 'Create')),
    h('label', { class: 'field', for: 'doc-title' }, h('span', { class: 'field-label' }, 'Title'), titleInput),
    h('label', { class: 'field', for: 'doc-project' }, h('span', { class: 'field-label' }, 'Project'), projectSelect),
    h('label', { class: 'check', for: 'doc-optional', id: 'optional-wrap' }, optionalBox, h('span', {}, 'Include optional sections')),
    sectionSummary,
    h('div', { class: 'form-actions' }, createBtn),
  );

  function updateForm() {
    const type = selectedId ? getTypeOrBlank(selectedId) : null;
    createBtn.disabled = !type;
    const sections = type?.template.sections || [];
    const req = sections.filter((s) => s.required).length;
    $optional().hidden = !sections.some((s) => !s.required);
    sectionSummary.textContent = !type
      ? 'Select a document type to continue.'
      : sections.length
        ? `${type.name}: ${req} required and ${sections.length - req} optional sections. Template ${type.template.variant}, v${type.template.provenance.version} (${type.userTemplate ? 'built by you from your examples' : 'starter structure, not an official institutional template'}).`
        : 'An empty document with no predefined sections.';
  }
  const $optional = () => form.querySelector('#optional-wrap');

  async function onCreate(e) {
    e.preventDefault();
    const type = getTypeOrBlank(selectedId);
    if (!selectedId) return;
    createBtn.disabled = true;
    try {
      const doc = await repo.documents.create({
        title: titleInput.value.trim() || `Untitled ${type.id === 'blank' ? 'document' : type.name.toLowerCase()}`,
        typeId: type.id,
        templateId: type.template.id,
        templateVersion: type.template.provenance?.version ?? null,
        projectId: projectSelect.value || null,
        brief: q,
        contentHtml: buildTemplateHtml(type, { includeOptional: optionalBox.checked }) || '<p><br></p>',
      });
      await repo.settings.recordTemplateUse(type.id);
      go(`/doc/${doc.id}`);
    } catch (err) {
      console.error(err);
      toast(`Couldn’t create the document: ${err.message}`, { kind: 'error' });
      createBtn.disabled = false;
    }
  }

  el.replaceChildren(
    h(
      'div',
      { class: 'page page-create' },
      pageHeader('Create', {
        subtitle: 'Describe what you need. Quire suggests a format and sets up its structure.',
        actions: [h('button', { class: 'btn btn-secondary', on: { click: () => importDocument({ repo, go, projectId: query.project }) } }, 'Import a file instead…')],
      }),
      h('section', { class: 'create-input' }, universalInput({ go, initial: q, autofocus: !q, projectId: query.project })),
      h('div', { class: 'create-layout' }, h('div', { class: 'create-main' }, interpretationBlock, allTypes), form),
    ),
  );
  syncTitle();
  updateForm();
}
