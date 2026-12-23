/** "Import a file" flow: pick → parse → confirm title/project/type → create document. */
import { importFile, ACCEPT } from '../domain/importers.js';
import { interpretRequest } from '../domain/intent.js';
import { DOCUMENT_TYPES, getUserTypes } from '../data/documentTypes.js';
import { htmlToText } from '../core/util.js';
import { formDialog, toast } from './shell.js';

export function pickFile(accept = ACCEPT) {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept });
    input.style.display = 'none';
    input.addEventListener('change', () => {
      resolve(input.files[0] || null);
      input.remove();
    });
    // Resolve null if the picker is dismissed (focus returns without a change event).
    window.addEventListener('focus', () => setTimeout(() => !input.files.length && (resolve(null), input.remove()), 600), { once: true });
    document.body.append(input);
    input.click();
  });
}

export function typeOptions() {
  return [
    { value: 'blank', label: 'No template (blank)' },
    ...DOCUMENT_TYPES.map((t) => ({ value: t.id, label: t.name })),
    ...getUserTypes().map((t) => ({ value: t.id, label: `${t.name} (your template)` })),
  ];
}

export async function parseWithFeedback(file) {
  toast(`Reading ${file.name}…`, { timeout: 1500 });
  try {
    return await importFile(file);
  } catch (err) {
    console.error(err);
    toast(`Couldn’t import ${file.name}: ${err.message}`, { kind: 'error', timeout: 6000 });
    return null;
  }
}

export async function importDocument({ repo, go, projectId = null, file = null }) {
  file = file || (await pickFile());
  if (!file) return;
  const result = await parseWithFeedback(file);
  if (!result) return;
  const projects = await repo.projects.list();
  const guess = interpretRequest(`${result.title}. ${htmlToText(result.html).slice(0, 400)}`);
  const suggested = guess.primary && guess.confidence !== 'low' ? guess.primary.id : 'blank';

  const r = await formDialog({
    title: 'Import document',
    description: [`Imported from ${file.name}.`, ...result.warnings].join(' '),
    fields: [
      { name: 'title', label: 'Title', value: result.title, required: true },
      { name: 'projectId', label: 'Project', type: 'select', value: projectId || '', options: [{ value: '', label: 'No project' }, ...projects.map((p) => ({ value: p.id, label: p.name }))] },
      {
        name: 'typeId',
        label: 'Document type',
        type: 'select',
        value: suggested,
        options: typeOptions(),
        hint: 'Sets the checklist and guidance. The imported text isn’t changed.',
      },
    ],
    confirmLabel: 'Import',
  });
  if (!r) return;
  const type = r.typeId;
  const doc = await repo.documents.create({
    title: r.title.trim() || result.title,
    typeId: type,
    templateId: type === 'blank' ? 'blank' : type,
    projectId: r.projectId || null,
    contentHtml: result.html,
    brief: '',
    importedFrom: { name: file.name, format: result.format, at: new Date().toISOString() },
  });
  toast('Imported', { kind: 'success' });
  go(`/doc/${doc.id}`);
}
