/** Settings: appearance, editor, data (backup/restore/clear), and integration status. */
import { h } from '../../core/dom.js';
import { pageHeader } from '../components.js';
import { applyTheme, toast, confirmDialog } from '../shell.js';
import { download } from '../../domain/export.js';
import { signOut, setModePreference } from '../../data/auth.js';
import { getCloudConfig, setLocalCloudConfig } from '../../config.js';
import { offerLocalImport } from '../../session.js';
import { runWorkflow } from '../../ai/client.js';
import { getOwnAi, setOwnAi, DEFAULT_MODEL } from '../../ai/direct.js';
import { STYLES } from '../../domain/citations.js';

export async function render(ctx) {
  const { el, repo, onSettingsChanged, workspace = {}, refresh } = ctx;
  const { account, cloudAvailable } = workspace;
  const s = await repo.settings.get();

  const select = (name, value, options) => {
    const el = h('select', { class: 'input', id: `set-${name}`, name }, options.map(([v, l]) => h('option', { value: v }, l)));
    el.value = String(value);
    return el;
  };
  const row = (label, control, hint) => h('label', { class: 'setting-row', for: control.id }, h('span', {}, h('span', { class: 'field-label' }, label), hint ? h('span', { class: 'field-hint' }, hint) : null), control);

  const theme = select('theme', s.theme, [['system', 'Match system'], ['light', 'Light'], ['dark', 'Dark']]);
  const font = select('editorFont', s.editorFont, [['serif', 'Serif'], ['sans', 'Sans-serif'], ['mono', 'Monospace']]);
  const size = select('editorFontSize', s.editorFontSize, [16, 17, 18, 19, 20, 22].map((n) => [n, `${n} px`]));
  const line = select('editorLineHeight', s.editorLineHeight, [[1.5, 'Compact (1.5)'], [1.7, 'Comfortable (1.7)'], [1.9, 'Airy (1.9)'], [2, 'Double (2.0)']]);
  const width = select('editorWidth', s.editorWidth, [[600, 'Narrow'], [720, 'Standard'], [860, 'Wide']]);

  const save = async (changes) => {
    try {
      const next = await repo.settings.update(changes);
      applyTheme(next.theme);
      onSettingsChanged?.(next);
      toast('Settings saved', { kind: 'success', timeout: 1500 });
    } catch (err) {
      toast(`Couldn’t save settings: ${err.message}`, { kind: 'error' });
    }
  };
  theme.addEventListener('change', () => save({ theme: theme.value }));
  font.addEventListener('change', () => save({ editorFont: font.value }));
  size.addEventListener('change', () => save({ editorFontSize: Number(size.value) }));
  line.addEventListener('change', () => save({ editorLineHeight: Number(line.value) }));
  width.addEventListener('change', () => save({ editorWidth: Number(width.value) }));

  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', id: 'import-file' });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const replace = await confirmDialog({
        title: 'Restore backup',
        description: `This backup has ${data.documents?.length ?? 0} documents and ${data.projects?.length ?? 0} projects. Items with the same id will be overwritten; everything else is kept.`,
        confirmLabel: 'Restore',
      });
      if (!replace) return;
      const r = await repo.importAll(data);
      toast(`Restored ${r.documents} documents and ${r.projects} projects`, { kind: 'success' });
    } catch (err) {
      toast(`Couldn’t restore: ${err.message}`, { kind: 'error' });
    }
  });

  const exportBackup = async () => {
    const data = await repo.exportAll();
    download(`quire-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json');
  };
  const clearAll = async () => {
    const ok = await confirmDialog({
      title: account ? 'Delete all data in your account?' : 'Delete all data on this device?',
      description: account
        ? `Every document, project and setting in ${account.email} will be permanently deleted, on every device. Export a backup first if you might need it.`
        : 'Every document, project and setting stored by Quire in this browser will be permanently deleted. Export a backup first if you might need it.',
      confirmLabel: 'Delete everything',
      danger: true,
    });
    if (!ok) return;
    await repo.clearAll();
    applyTheme('system');
    toast(account ? 'All account data deleted' : 'All local data deleted', { kind: 'success' });
    render(ctx);
  };

  el.replaceChildren(
    h(
      'div',
      { class: 'page page-narrow' },
      pageHeader('Settings'),
      accountPanel(),
      h('section', { class: 'panel' }, h('h2', {}, 'Appearance'), row('Theme', theme)),
      h(
        'section',
        { class: 'panel' },
        h('h2', {}, 'Editor'),
        h('p', { class: 'muted small' }, 'These change how documents look while you write. They don’t change the document’s content or structure.'),
        row('Font', font),
        row('Text size', size),
        row('Line spacing', line),
        row('Page width', width),
      ),
      h(
        'section',
        { class: 'panel' },
        h('h2', {}, 'Your data'),
        h(
          'p',
          { class: 'small' },
          account
            ? 'Everything is saved to your account and syncs between devices where you sign in.'
            : repo.isPersistent
              ? `Everything is saved in this browser on this device (${repo.backendName}) and is not synced.`
              : 'This browser is blocking local storage, so nothing will persist after you close the tab.',
        ),
        h(
          'div',
          { class: 'button-row' },
          h('button', { class: 'btn btn-secondary', id: 'export-backup', on: { click: exportBackup } }, 'Export backup (.json)'),
          h('label', { class: 'btn btn-secondary', for: 'import-file' }, 'Restore from backup…'),
          fileInput,
          h('button', { class: 'btn btn-danger-ghost', on: { click: clearAll } }, 'Delete all data…'),
        ),
      ),
      researchPanel(),
      aiPanel(),
    ),
  );

  function accountPanel() {
    const panel = h('section', { class: 'panel', id: 'account-panel' }, h('h2', {}, 'Account'));
    if (account) {
      panel.append(
        h('dl', { class: 'facts' }, h('dt', {}, 'Signed in as'), h('dd', { id: 'account-email' }, account.email), h('dt', {}, 'Sync'), h('dd', {}, 'On. Changes save to your account as you work.')),
        h(
          'div',
          { class: 'button-row' },
          h('button', { class: 'btn btn-secondary', on: { click: () => offerLocalImport(workspace, { force: true, onDone: refresh }) } }, 'Copy this browser’s local work to my account…'),
          h('button', { class: 'btn btn-ghost', id: 'sign-out', on: { click: async () => (await signOut(), location.reload()) } }, 'Sign out'),
        ),
      );
    } else if (cloudAvailable) {
      panel.append(
        h('p', { class: 'small' }, 'You’re using Quire on this device only. Sign in to sync across devices; you’ll be offered a copy of the work saved here.'),
        h('div', { class: 'button-row' }, h('button', { class: 'btn btn-primary', id: 'sign-in', on: { click: () => (setModePreference(null), location.reload()) } }, 'Sign in')),
      );
    } else {
      panel.append(
        h('p', { class: 'small' }, 'Quire is running on this device only: your work is saved in this browser and nothing is sent anywhere. Use Export backup (below) to keep a copy.'),
        syncForm(),
      );
    }
    if (getCloudConfig()?.source === 'browser' && cloudAvailable) {
      panel.append(
        h(
          'p',
          { class: 'small muted' },
          'Sync is connected in this browser to ',
          h('code', {}, getCloudConfig().supabaseUrl.replace(/^https:\/\//, '')),
          '. ',
          h(
            'button',
            {
              class: 'link-btn',
              type: 'button',
              id: 'disconnect-sync',
              on: {
                click: async () => {
                  if (!(await confirmDialog({ title: 'Disconnect sync in this browser?', description: 'You’ll be signed out here and Quire will go back to saving in this browser only. Nothing in your account is deleted.', confirmLabel: 'Disconnect' }))) return;
                  if (account) await signOut().catch(() => {});
                  setLocalCloudConfig(null);
                  setModePreference(null);
                  location.reload();
                },
              },
            },
            'Disconnect',
          ),
        ),
      );
    }
    return panel;
  }

  function syncForm() {
    const url = h('input', { class: 'input', id: 'sync-url', placeholder: 'https://your-project.supabase.co', autocomplete: 'off' });
    const key = h('input', { class: 'input', id: 'sync-key', placeholder: 'sb_publishable_…', autocomplete: 'off' });
    const connect = async () => {
      const u = url.value.trim();
      const k = key.value.trim();
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(u) && !/^https:\/\/\S+$/.test(u)) return toast('Enter the project URL, starting with https://', { kind: 'error' });
      if (!k) return toast('Enter the publishable key.', { kind: 'error' });
      if (/^sb_secret_|service_role/i.test(k)) return toast('That’s a secret key. Use the publishable key; never paste secret keys into Quire.', { kind: 'error', timeout: 6000 });
      setLocalCloudConfig(u, k);
      setModePreference(null);
      location.reload();
    };
    return h(
      'details',
      { class: 'sync-details' },
      h('summary', { class: 'small' }, 'Sync across devices (optional, advanced)'),
      h('p', { class: 'small muted' }, 'Connect your own free Supabase project to sign in and sync between devices. Setup takes about 20 minutes; see SETUP.md in the Quire repository.'),
      h('label', { class: 'field', for: 'sync-url' }, h('span', { class: 'field-label' }, 'Supabase project URL'), url),
      h('label', { class: 'field', for: 'sync-key' }, h('span', { class: 'field-label' }, 'Publishable key'), key),
      h('div', { class: 'button-row' }, h('button', { class: 'btn btn-secondary', id: 'sync-connect', type: 'button', on: { click: connect } }, 'Connect and sign in')),
    );
  }

  function researchPanel() {
    const style = select('citationStyle', s.citationStyle || 'apa', STYLES.map((x) => [x.id, x.name]));
    style.addEventListener('change', () => save({ citationStyle: style.value }));
    const key = h('input', { type: 'password', class: 'input', id: 'set-openalex', autocomplete: 'off', placeholder: 'Paste your OpenAlex API key' });
    key.value = s.openAlexKey || '';
    key.addEventListener('change', () => save({ openAlexKey: key.value.trim() }));
    return h(
      'section',
      { class: 'panel', id: 'research-panel' },
      h('h2', {}, 'Research & citations'),
      row('Default citation style', style, 'New documents use this; each document can change it.'),
      h(
        'label',
        { class: 'field', for: 'set-openalex' },
        h('span', { class: 'field-label' }, 'OpenAlex API key (optional)'),
        key,
        h('span', { class: 'field-hint' }, 'Free from openalex.org → Settings → API. It adds abstracts and open-access links to Research searches. Crossref search works without it. The key is saved with your settings', account ? ' in your account.' : ' in this browser.'),
      ),
    );
  }

  function aiPanel() {
    const own = getOwnAi();
    const key = h('input', { type: 'password', class: 'input', id: 'set-gemini-key', autocomplete: 'off', placeholder: 'Paste your Gemini API key' });
    key.value = own?.apiKey || '';
    const model = h('input', { type: 'text', class: 'input', id: 'set-gemini-model', autocomplete: 'off', placeholder: DEFAULT_MODEL });
    model.value = own?.model || DEFAULT_MODEL;
    const saveKey = () => {
      setOwnAi(key.value.trim(), model.value.trim() || DEFAULT_MODEL);
      status.textContent = key.value.trim() ? 'Saved in this browser. Writing help is on.' : 'Key removed. Writing help is off unless you’re signed in to an account with AI set up.';
      status.className = 'small ok-text';
    };
    key.addEventListener('change', saveKey);
    model.addEventListener('change', saveKey);
    const status = h('p', { class: 'small', id: 'ai-key-status', role: 'status', 'aria-live': 'polite' });

    const result = h('p', { class: 'small', id: 'ai-test-result', role: 'status', 'aria-live': 'polite' });
    const btn = h('button', { class: 'btn btn-secondary', id: 'ai-test' }, 'Test writing help');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      result.className = 'small';
      result.textContent = 'Contacting the AI service…';
      try {
        const r = await runWorkflow('connection-test');
        result.textContent = `Working. Model: ${r.model}.${r.usage ? ` Requests left today: ${r.usage.remaining} of ${r.usage.limit}.` : ''}`;
        result.classList.add('ok-text');
      } catch (err) {
        result.textContent = `Not working: ${err.message}`;
        result.classList.add('error-text');
      } finally {
        btn.disabled = false;
      }
    });

    return h(
      'section',
      { class: 'panel', id: 'ai-panel' },
      h('h2', {}, 'Writing help (AI)'),
      h('p', { class: 'small' }, 'Refine selected text, find a word, and get unstuck with questions. Quire’s AI never writes your document for you.'),
      h(
        'ol',
        { class: 'small steps' },
        h('li', {}, 'Get a free key at ', h('a', { class: 'link', href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'aistudio.google.com/apikey'), ' (sign in with any Google account; no card needed).'),
        h('li', {}, 'Paste it below.'),
      ),
      h('label', { class: 'field', for: 'set-gemini-key' }, h('span', { class: 'field-label' }, 'Gemini API key'), key),
      h('label', { class: 'field', for: 'set-gemini-model' }, h('span', { class: 'field-label' }, 'Model'), model, h('span', { class: 'field-hint' }, 'Any Gemini model your key can use. The default works on the free tier.')),
      status,
      h('div', { class: 'button-row' }, btn),
      result,
      h(
        'p',
        { class: 'small muted' },
        'Your key is stored only in this browser and is sent only to Google. On Google’s free tier, prompts may be used to improve Google’s products, so keep confidential text out of writing help.',
        account ? ' Without a key of your own, writing help uses your account’s server function instead.' : '',
      ),
    );
  }

}
