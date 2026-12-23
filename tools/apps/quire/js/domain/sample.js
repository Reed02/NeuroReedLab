/** A small sample project so first-time users can see a document in progress. */
import { getDocumentType } from '../data/documentTypes.js';
import { buildTemplateHtml } from './documents.js';

export async function createSample(repo) {
  const project = await repo.projects.create({
    name: 'Sample: scholarship application',
    description: 'An example project to explore. Delete it whenever you like.',
    instructions: 'Audience: a scholarship committee of faculty from several departments. Limit: 650 words. Keep the tone personal but professional.',
  });
  const type = getDocumentType('personal-statement');
  let html = buildTemplateHtml(type);
  // Fill the first two sections so the checklist and suggestions have something to show.
  html = html.replace(
    /(<h2 data-section="hook">[^<]*<\/h2>)<p[^>]*><br><\/p>/,
    '$1<p>The first time I watched a brain–computer interface move a cursor, the room went quiet. Nobody spoke until the person using it laughed.</p>',
  );
  html = html.replace(
    /(<h2 data-section="motivation">[^<]*<\/h2>)<p[^>]*><br><\/p>/,
    '$1<p>I want to study neuroengineering because I want to build tools that give people back the ability to communicate.</p>',
  );
  const doc = await repo.documents.create({
    title: 'Personal statement (sample)',
    typeId: type.id,
    templateId: type.template.id,
    templateVersion: type.template.provenance.version,
    projectId: project.id,
    brief: 'A personal statement for a neuroengineering scholarship.',
    contentHtml: html,
  });
  return { project, doc };
}
