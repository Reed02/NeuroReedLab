/**
 * Application shell: sidebar navigation, mobile drawer, theme application,
 * toasts and modal dialogs. Views render into #view.
 */
import { h, $, icon } from '../core/dom.js';

export const NAV = [
  { id: 'home', label: 'Home', path: '/home', icon: 'home' },
  { id: 'create', label: 'Create', path: '/create', icon: 'create' },
  { id: 'documents', label: 'Documents', path: '/documents', icon: 'documents' },
  { id: 'projects', label: 'Projects', path: '/projects', icon: 'projects' },
  { id: 'research', label: 'Research', path: '/research', icon: 'research' },
  { id: 'templates', label: 'Templates', path: '/templates', icon: 'templates' },
  { id: 'references', label: 'References', path: '/references', icon: 'references' },
  { id: 'settings', label: 'Settings', path: '/settings', icon: 'settings' },
];

export function renderShell(root) {
  const nav = h(
    'nav',
    { class: 'nav', 'aria-label': 'Main' },
    NAV.map((item) =>
      h(
        'a',
        { class: 'nav-link', href: `#${item.path}`, dataset: { nav: item.id } },
        icon(item.icon),
        h('span', {}, item.label),
        item.planned ? h('span', { class: 'nav-tag', title: 'Not built yet' }, 'Planned') : null,
      ),
    ),
  );

  const sidebar = h(
    'aside',
    { class: 'sidebar', id: 'sidebar' },
    h('a', { class: 'brand', href: '#/home' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'Q'), h('span', { class: 'brand-name' }, 'Quire')),
    nav,
    h('div', { class: 'sidebar-foot' }, h('button', { class: 'btn btn-secondary btn-sm install-btn', id: 'install-app', type: 'button', hidden: true }, icon('download', 14), 'Install app'), h('span', { class: 'storage-pill', id: 'storage-pill' }, '…')),
  );

  const topbar = h(
    'header',
    { class: 'topbar' },
    h('button', { class: 'icon-btn', 'aria-label': 'Open menu', on: { click: () => toggleDrawer(true) } }, icon('menu', 20)),
    h('a', { class: 'brand', href: '#/home' }, h('span', { class: 'brand-mark' }, 'Q'), h('span', { class: 'brand-name' }, 'Quire')),
  );

  const scrim = h('div', { class: 'scrim', on: { click: () => toggleDrawer(false) } });
  const main = h('main', { class: 'main', id: 'view', tabindex: '-1' });
  const toasts = h('div', { class: 'toasts', id: 'toasts', role: 'status', 'aria-live': 'polite' });

  root.replaceChildren(h('div', { class: 'app' }, sidebar, scrim, h('div', { class: 'content' }, topbar, main)), toasts);
  nav.addEventListener('click', () => toggleDrawer(false));
  setupInstallButton();
  return main;
}

export function toggleDrawer(open) {
  document.body.classList.toggle('drawer-open', open);
}

export function setActiveNav(id) {
  for (const a of document.querySelectorAll('.nav-link')) {
    const active = a.dataset.nav === id;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

export function setStorageStatus(backendName, persistent, account) {
  const pill = $('#storage-pill');
  if (!pill) return;
  pill.classList.toggle('warn', !persistent);
  if (account) {
    pill.textContent = `Synced · ${account.email}`;
    pill.title = 'Your work is saved to your account and available on any device where you sign in.';
  } else if (persistent) {
    pill.textContent = `This device only · ${backendName}`;
    pill.title = 'Your work is stored in this browser on this device and is not synced.';
  } else {
    pill.textContent = 'Not saving — storage unavailable';
    pill.title = 'This browser blocked local storage. Changes will be lost when you close the tab.';
  }
}

export function applyTheme(theme) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function toast(message, { kind = 'info', timeout = 3200 } = {}) {
  const el = h('div', { class: `toast toast-${kind}` }, message);
  $('#toasts').append(el);
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 250);
  }, timeout);
}

/**
 * Generic modal built on <dialog>. `fields` are rendered as labelled inputs.
 * Resolves with an object of field values, or null if cancelled.
 */
export function formDialog({ title, description, fields = [], confirmLabel = 'Save', danger = false }) {
  return new Promise((resolve) => {
    const inputs = {};
    const form = h(
      'form',
      { method: 'dialog', class: 'dialog-body' },
      h('h2', { class: 'dialog-title' }, title),
      description ? h('p', { class: 'muted' }, description) : null,
      fields.map((f) => {
        const id = `f-${f.name}`;
        let input;
        if (f.type === 'textarea') input = h('textarea', { id, name: f.name, rows: f.rows || 3, placeholder: f.placeholder || '' });
        else if (f.type === 'select')
          input = h('select', { id, name: f.name }, f.options.map((o) => h('option', { value: o.value }, o.label)));
        else input = h('input', { id, name: f.name, type: 'text', placeholder: f.placeholder || '', autocomplete: 'off' });
        input.value = f.value ?? '';
        if (f.required) input.required = true;
        inputs[f.name] = input;
        return h('label', { class: 'field', for: id }, h('span', { class: 'field-label' }, f.label), input, f.hint ? h('span', { class: 'field-hint' }, f.hint) : null);
      }),
      h(
        'div',
        { class: 'dialog-actions' },
        h('button', { type: 'button', class: 'btn btn-ghost', value: 'cancel', on: { click: () => close(null) } }, 'Cancel'),
        h('button', { type: 'submit', class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, value: 'ok' }, confirmLabel),
      ),
    );
    const dialog = h('dialog', { class: 'dialog' }, form);
    let settled = false;
    const close = (value) => {
      if (settled) return;
      settled = true;
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      close(Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value])));
    });
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      close(null);
    });
    document.body.append(dialog);
    dialog.showModal();
    (Object.values(inputs)[0] || form.querySelector('[type=submit]')).focus();
  });
}

export async function confirmDialog({ title, description, confirmLabel = 'Confirm', danger = false }) {
  return (await formDialog({ title, description, confirmLabel, danger })) !== null;
}

/** Shows "Install app" where the browser offers installation (Chrome, Edge, Android). */
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  const btn = document.getElementById('install-app');
  if (btn) btn.hidden = false;
});
window.addEventListener('appinstalled', () => {
  deferredInstall = null;
  const btn = document.getElementById('install-app');
  if (btn) btn.hidden = true;
});
function setupInstallButton() {
  const btn = document.getElementById('install-app');
  if (!btn) return;
  btn.hidden = !deferredInstall;
  btn.addEventListener('click', async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice.catch(() => null);
    deferredInstall = null;
    btn.hidden = true;
  });
}
