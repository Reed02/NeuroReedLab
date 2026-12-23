/**
 * Entry point: boots storage, renders the shell, and routes between views.
 * Each view's render() may return a cleanup function (sync or async); it is
 * awaited before the next view renders so the editor can flush unsaved work.
 */
import { openWorkspace, offerLocalImport } from './session.js';
import { setUserTemplates } from './data/documentTypes.js';
import { createRouter } from './core/router.js';
import { h } from './core/dom.js';
import { renderShell, setActiveNav, setStorageStatus, applyTheme, toast } from './ui/shell.js';
import * as home from './ui/views/home.js';
import * as create from './ui/views/create.js';
import * as documents from './ui/views/documents.js';
import * as projects from './ui/views/projects.js';
import * as templates from './ui/views/templates.js';
import * as editor from './ui/views/editor.js';
import * as settings from './ui/views/settings.js';
import * as research from './ui/views/research.js';
import * as references from './ui/views/references.js';
import * as examples from './ui/views/examples.js';

const FONT_STACKS = {
  serif: "'Iowan Old Style', 'Charter', 'Palatino Linotype', Palatino, Georgia, serif",
  sans: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
};

function applyEditorSettings(s) {
  const root = document.documentElement.style;
  root.setProperty('--editor-font', FONT_STACKS[s.editorFont] || FONT_STACKS.serif);
  root.setProperty('--editor-size', `${s.editorFontSize}px`);
  root.setProperty('--editor-line', String(s.editorLineHeight));
  root.setProperty('--editor-width', `${s.editorWidth}px`);
}

async function boot() {
  const root = document.getElementById('app');
  const workspace = await openWorkspace(root);
  if (!workspace) return; // sign-in screen is showing
  const { repo, account } = workspace;

  // Register the user's own templates so every view can resolve them, and keep them current.
  const loadUserTemplates = async () => {
    try {
      setUserTemplates(await repo.userTemplates.list());
    } catch (err) {
      // e.g. the 0.3.0 database migration hasn't been run yet; everything else still works.
      console.warn('[templates] could not load your templates:', err.message);
      toast('Some new features need a database update. See SETUP.md → “After updating Quire”.', { kind: 'error', timeout: 8000 });
    }
  };
  const view = renderShell(root);
  await loadUserTemplates();
  repo.onChange((e) => e.type === 'userTemplates' && loadUserTemplates());

  setStorageStatus(repo.backendName, repo.isPersistent, account);

  let current = await repo.settings.get();
  applyTheme(current.theme);
  applyEditorSettings(current);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(current.theme));
  const onSettingsChanged = (s) => {
    current = s;
    applyEditorSettings(s);
  };

  const routes = [
    { path: '/home', nav: 'home', title: 'Home', view: home.render },
    { path: '/create', nav: 'create', title: 'Create', view: create.render },
    { path: '/documents', nav: 'documents', title: 'Documents', view: documents.render },
    { path: '/doc/:id', nav: 'documents', title: 'Editor', view: editor.render },
    { path: '/projects', nav: 'projects', title: 'Projects', view: projects.renderList },
    { path: '/projects/:id', nav: 'projects', title: 'Project', view: projects.renderDetail },
    { path: '/templates', nav: 'templates', title: 'Templates', view: templates.renderList },
    { path: '/templates/:id', nav: 'templates', title: 'Template', view: templates.renderDetail },
    { path: '/settings', nav: 'settings', title: 'Settings', view: settings.render },
    { path: '/research', nav: 'research', title: 'Research', view: research.render },
    { path: '/references', nav: 'references', title: 'References', view: references.render },
    { path: '/examples', nav: 'templates', title: 'Examples', view: examples.renderList },
    { path: '/examples/:id', nav: 'templates', title: 'Example', view: examples.renderDetail },
  ];
  const notFound = {
    nav: null,
    title: 'Not found',
    view: ({ el }) => el.replaceChildren(h('div', { class: 'page' }, h('h1', { class: 'page-title' }, 'Page not found'), h('a', { class: 'btn btn-secondary', href: '#/home' }, 'Go home'))),
  };

  let cleanup = null;
  let seq = 0;
  const router = createRouter(routes, {
    notFound,
    async onRoute({ route, params, query }) {
      const mySeq = ++seq;
      try {
        if (cleanup) await cleanup();
      } catch (err) {
        console.error('[cleanup]', err);
        toast('Your last change may not have saved. Please check the document.', { kind: 'error' });
      }
      cleanup = null;
      if (mySeq !== seq) return; // a newer navigation started while we waited
      setActiveNav(route.nav);
      document.title = `${route.title} · Quire`;
      document.body.dataset.view = route.path || 'none';
      try {
        const result = await route.view({ el: view, repo, params, query, go: router.go, onSettingsChanged, workspace, refresh: () => router.start() });
        if (mySeq !== seq) return typeof result === 'function' && result();
        cleanup = typeof result === 'function' ? result : null;
        view.scrollTop = 0;
        window.scrollTo(0, 0);
      } catch (err) {
        console.error(err);
        view.replaceChildren(h('div', { class: 'page' }, h('h1', { class: 'page-title' }, 'Something went wrong'), h('p', { class: 'muted' }, err.message), h('a', { class: 'btn btn-secondary', href: '#/home' }, 'Go home')));
      }
    },
  });
  router.start();
  offerLocalImport(workspace, { onDone: () => router.start() });
}

// Installable app + offline support. Skipped where service workers aren't allowed.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.info('[offline] not available here:', err.message));
}

boot().catch((err) => {
  console.error(err);
  document.getElementById('app').textContent = `Quire couldn’t start: ${err.message}`;
});
