/** Menu actions for a document, shared by every list that shows documents. */
import { formDialog, confirmDialog, toast } from './shell.js';
import { exportDocument } from '../domain/export.js';

export function documentMenuItems(doc, { repo, projects, onChanged, go }) {
  const run = (fn, okMsg) => async () => {
    try {
      const result = await fn();
      if (result === false) return;
      if (okMsg) toast(okMsg, { kind: 'success' });
      onChanged?.();
    } catch (err) {
      console.error(err);
      toast(`Couldn’t complete that: ${err.message}`, { kind: 'error' });
    }
  };

  return [
    { label: 'Open', onSelect: () => go(`/doc/${doc.id}`) },
    {
      label: 'Rename…',
      onSelect: run(async () => {
        const r = await formDialog({ title: 'Rename document', fields: [{ name: 'title', label: 'Title', value: doc.title, required: true }], confirmLabel: 'Rename' });
        if (!r) return false;
        await repo.documents.update(doc.id, { title: r.title.trim() });
      }, 'Renamed'),
    },
    {
      label: 'Move to project…',
      onSelect: run(async () => {
        const r = await formDialog({
          title: 'Move to project',
          fields: [{ name: 'projectId', label: 'Project', type: 'select', value: doc.projectId || '', options: [{ value: '', label: 'No project' }, ...projects.map((p) => ({ value: p.id, label: p.name }))] }],
          confirmLabel: 'Move',
        });
        if (!r) return false;
        await repo.documents.update(doc.id, { projectId: r.projectId || null });
      }, 'Moved'),
    },
    { label: 'Duplicate', onSelect: run(() => repo.documents.duplicate(doc.id), 'Duplicated') },
    { label: 'Export as Markdown', onSelect: () => exportDocument(doc, 'md') },
    { label: 'Export as HTML', onSelect: () => exportDocument(doc, 'html') },
    { label: 'Export as plain text', onSelect: () => exportDocument(doc, 'txt') },
    doc.archived
      ? { label: 'Restore from archive', onSelect: run(() => repo.documents.update(doc.id, { archived: false }, { touch: false }), 'Restored') }
      : { label: 'Archive', onSelect: run(() => repo.documents.update(doc.id, { archived: true }, { touch: false }), 'Archived') },
    {
      label: 'Delete…',
      danger: true,
      onSelect: run(async () => {
        const ok = await confirmDialog({
          title: 'Delete this document?',
          description: `“${doc.title}” will be permanently removed from this device. This can’t be undone.`,
          confirmLabel: 'Delete',
          danger: true,
        });
        if (!ok) return false;
        await repo.documents.remove(doc.id);
      }, 'Deleted'),
    },
  ];
}
