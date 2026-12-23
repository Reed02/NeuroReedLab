/**
 * Decides which workspace to open at startup:
 *   - Supabase not configured           → local mode (this browser only)
 *   - configured, signed in             → cloud mode (Supabase adapter)
 *   - configured, signed out            → sign-in screen, unless the user chose local mode
 */
import { isCloudConfigured } from './config.js';
import { createRepository } from './data/repository.js';
import { createSupabaseAdapter } from './data/storage/supabase.js';
import { getClient, getSession, getModePreference, setModePreference, onAuthChange } from './data/auth.js';
import { readLocalData, importIntoAccount, wasImportOffered, markImportOffered } from './data/migrate.js';
import { renderSignIn } from './ui/views/signin.js';
import { confirmDialog, toast } from './ui/shell.js';

const useLocally = () => {
  setModePreference('local');
  location.reload();
};

/** Returns { repo, account } or null when the sign-in screen was shown instead. */
export async function openWorkspace(root) {
  if (!isCloudConfigured()) {
    const repo = createRepository();
    await repo.init();
    return { repo, account: null, cloudAvailable: false };
  }

  let session = null;
  try {
    session = await getSession();
  } catch (err) {
    console.error('[session]', err);
    renderSignIn(root, { onUseLocally: useLocally, error: `Couldn’t reach your account service (${err.message}). Check your connection and reload.` });
    return null;
  }

  if (!session) {
    if (getModePreference() === 'local') {
      const repo = createRepository();
      await repo.init();
      return { repo, account: null, cloudAvailable: true };
    }
    renderSignIn(root, { onUseLocally: useLocally });
    return null;
  }

  const client = await getClient();
  const adapter = createSupabaseAdapter({ client, userId: session.user.id });
  const repo = createRepository({ adapter });
  try {
    await repo.init();
  } catch (err) {
    console.error('[session]', err);
    renderSignIn(root, {
      onUseLocally: useLocally,
      error: `Signed in, but your workspace couldn’t load: ${err.message}. If this is a new installation, the database migration may not have been applied.`,
    });
    return null;
  }
  setModePreference(null);
  await onAuthChange((event) => {
    if (event === 'SIGNED_OUT') location.reload();
  });
  return { repo, account: { id: session.user.id, email: session.user.email }, cloudAvailable: true, adapter };
}

/** After sign-in: offer once to copy this browser's local documents into the account. */
export async function offerLocalImport({ account, adapter }, { force = false, onDone } = {}) {
  if (!account) return;
  if (!force && wasImportOffered(account.id)) return;
  const localRepo = createRepository();
  await localRepo.init();
  if (!localRepo.isPersistent) return;
  const local = await readLocalData(localRepo);
  if (!local.documents.length && !local.projects.length && !local.references.length && !local.examples.length && !local.userTemplates.length) {
    if (force) toast('There’s no local data in this browser to copy.');
    markImportOffered(account.id, 'empty');
    return;
  }
  const ok = await confirmDialog({
    title: 'Copy this browser’s work into your account?',
    description: `This browser has ${local.documents.length} document${local.documents.length === 1 ? '' : 's'} and ${local.projects.length} project${local.projects.length === 1 ? '' : 's'}${local.references.length ? `, plus ${local.references.length} reference${local.references.length === 1 ? '' : 's'}` : ''} saved locally. Copies will be added to ${account.email}. The local copies stay where they are.`,
    confirmLabel: 'Copy to my account',
  });
  if (!ok) {
    markImportOffered(account.id, 'declined');
    if (!force) toast('You can copy local data later from Settings.');
    return;
  }
  try {
    const r = await importIntoAccount(local, adapter);
    markImportOffered(account.id, 'imported');
    toast(`Copied ${r.documents} documents and ${r.projects} projects to your account`, { kind: 'success' });
    onDone?.();
  } catch (err) {
    console.error(err);
    toast(`Copy stopped partway: ${err.message}. Anything already copied is in your account; you can try again from Settings.`, { kind: 'error', timeout: 8000 });
    onDone?.();
  }
}
