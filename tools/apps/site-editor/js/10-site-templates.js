/* =====================================================================
   10 — Source of the files the editor adds to YOUR website when you first
   use click-to-define: css/definitions.css and js/definitions.js.
   Edit them here as normal code. (String.raw keeps every character as-is;
   just don't use backticks or ${ inside these two blocks.)
   ===================================================================== */
const DEFINITIONS_CSS_SRC = String.raw`/* ============================================================
   definitions.css — Click-to-define terms + sidebar panel
   ============================================================
   Works together with js/definitions.js and data/definitions.json.
   See js/definitions.js for how terms are wired up.
   ============================================================ */

.def-term {
  cursor: help;
  border-radius: 2px;
  transition: background 0.15s ease;
}

.def-term:hover,
.def-term:focus-visible {
  background: var(--accent-light, #EEEDFE);
}

.def-term.def-term--active {
  background: var(--accent-mid, #CECBF6);
}

/* ── Sidebar panel ── */
#def-sidebar {
  position: fixed;
  top: 0;
  right: 0;
  height: 100%;
  width: var(--def-sidebar-width, 360px);
  max-width: 92vw;
  background: var(--bg, #fff);
  border-left: 1px solid var(--border, rgba(0,0,0,0.08));
  box-shadow: -8px 0 24px rgba(0,0,0,0.12);
  z-index: 9999;
  transform: translateX(100%);
  transition: transform 0.25s ease;
  display: flex;
  flex-direction: column;
}

#def-sidebar.def-sidebar--open {
  transform: translateX(0);
}

#def-sidebar .def-sidebar-resize {
  position: absolute;
  top: 0;
  left: -3px;
  width: 6px;
  height: 100%;
  cursor: ew-resize;
  z-index: 2;
}

#def-sidebar .def-sidebar-resize:hover,
#def-sidebar.def-sidebar--resizing .def-sidebar-resize {
  background: var(--accent, #5C5AE8);
  opacity: 0.35;
}

#def-sidebar .def-sidebar-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 20px 20px 14px;
  border-bottom: 1px solid var(--border, rgba(0,0,0,0.08));
}

#def-sidebar .def-sidebar-term {
  font-family: 'DM Serif Display', serif;
  font-size: 22px;
  line-height: 1.25;
  color: var(--text-primary, #1a1a1a);
  margin: 0;
}

#def-sidebar .def-sidebar-close {
  border: none;
  background: var(--bg-surface, #f7f7f5);
  color: var(--text-secondary, #6b6b6b);
  width: 28px;
  height: 28px;
  min-width: 28px;
  border-radius: 50%;
  cursor: pointer;
  font-size: 15px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

#def-sidebar .def-sidebar-close:hover {
  background: var(--accent-light, #EEEDFE);
  color: var(--accent-dark, #3C3489);
}

#def-sidebar .def-sidebar-body {
  padding: 18px 20px 24px;
  overflow-y: auto;
  flex: 1;
}

#def-sidebar .def-sidebar-definition {
  font-size: 14.5px;
  line-height: 1.7;
  color: var(--text-primary, #1a1a1a);
  white-space: pre-wrap;
  margin: 0 0 20px;
}

#def-sidebar .def-sidebar-links-label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: var(--text-muted, #a0a0a0);
  margin: 0 0 8px;
}

#def-sidebar .def-sidebar-links {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

#def-sidebar .def-sidebar-links a {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13.5px;
  color: var(--accent-dark, #3C3489);
  text-decoration: none;
  padding: 8px 10px;
  border: 1px solid var(--border, rgba(0,0,0,0.08));
  border-radius: var(--radius-md, 10px);
  transition: border-color 0.15s ease, background 0.15s ease;
}

#def-sidebar .def-sidebar-links a:hover {
  border-color: var(--border-hover, #AFA9EC);
  background: var(--accent-light, #EEEDFE);
}

#def-sidebar .def-sidebar-links a::before {
  content: "↳";
  color: var(--accent, #5C5AE8);
}

#def-sidebar .def-sidebar-empty {
  font-size: 13px;
  color: var(--text-muted, #a0a0a0);
}

@media (max-width: 640px) {
  #def-sidebar { width: 100vw; max-width: 100vw; }
  #def-sidebar .def-sidebar-resize { display: none; }
}
`;

const DEFINITIONS_JS_SRC = String.raw`/* ============================================================
   definitions.js — Click-to-define terms + resizable sidebar
   ============================================================
   HOW IT WORKS:
   Any word/phrase wrapped like this in the page HTML becomes
   clickable and shows its definition in a right-hand sidebar:

     <span class="def-term" data-def="eeg">EEG</span>

   The "eeg" key is looked up in data/definitions.json, e.g.:

     {
       "eeg": {
         "term": "EEG",
         "definition": "Electroencephalography — a method of...",
         "links": [
           { "text": "Wikipedia: EEG", "url": "https://..." }
         ]
       }
     }

   The site-editor.html tool creates these spans and writes to
   data/definitions.json automatically when you right-click a
   word in Edit Mode and choose "Add Definition". You normally
   won't need to hand-edit this file or the JSON.

   PAGES IN SUBFOLDERS (e.g. blog/my-post.html):
   Just like nav.js, set window.SITE_BASE BEFORE this script:
     <script>window.SITE_BASE = "../";<\/script>
   Root-level pages don't need it.

   PREVIEWING INSIDE THE EDITOR / OPENING THE FILE DIRECTLY:
   Browsers block fetch() of local files when a page is opened straight
   from disk (file://), so this script never depends on that alone.
   The site-editor.html tool bakes the current data directly into each
   page as window.__SITE_DEFINITIONS__ whenever you save a definition,
   so it works the moment you open the file — no server needed. It
   still falls back to fetching data/definitions.json if that global
   isn't present, which covers real web hosting too.
   ============================================================ */

(function () {

  const base = window.SITE_BASE || '';
  const DEFAULT_WIDTH = 360;
  const MIN_WIDTH = 260;
  const MAX_WIDTH = 640;

  let definitions = {};
  let sidebarEl = null;
  let activeTermEl = null;

  function buildSidebar() {
    if (sidebarEl) return sidebarEl;

    const storedWidth = parseInt(localStorage.getItem('def-sidebar-width') || '', 10);
    const width = (storedWidth && storedWidth >= MIN_WIDTH && storedWidth <= MAX_WIDTH) ? storedWidth : DEFAULT_WIDTH;
    document.documentElement.style.setProperty('--def-sidebar-width', width + 'px');

    sidebarEl = document.createElement('aside');
    sidebarEl.id = 'def-sidebar';
    sidebarEl.setAttribute('role', 'complementary');
    sidebarEl.setAttribute('aria-label', 'Definition');
    sidebarEl.innerHTML =
      '<div class="def-sidebar-resize"></div>' +
      '<div class="def-sidebar-head">' +
        '<h3 class="def-sidebar-term"></h3>' +
        '<button class="def-sidebar-close" aria-label="Close definition">✕</button>' +
      '</div>' +
      '<div class="def-sidebar-body">' +
        '<p class="def-sidebar-definition"></p>' +
        '<div class="def-sidebar-links-wrap"></div>' +
      '</div>';

    document.body.appendChild(sidebarEl);

    sidebarEl.querySelector('.def-sidebar-close').addEventListener('click', closeSidebar);

    // ── Resize handle ──
    const handle = sidebarEl.querySelector('.def-sidebar-resize');
    let dragging = false;
    handle.addEventListener('mousedown', (e) => {
      dragging = true;
      sidebarEl.classList.add('def-sidebar--resizing');
      e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const newWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, window.innerWidth - e.clientX));
      document.documentElement.style.setProperty('--def-sidebar-width', newWidth + 'px');
    });
    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      sidebarEl.classList.remove('def-sidebar--resizing');
      const finalWidth = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--def-sidebar-width'), 10);
      if (finalWidth) localStorage.setItem('def-sidebar-width', finalWidth);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSidebar();
    });

    return sidebarEl;
  }

  function openSidebar(entry, termEl) {
    const el = buildSidebar();

    if (activeTermEl) activeTermEl.classList.remove('def-term--active');
    activeTermEl = termEl || null;
    if (activeTermEl) activeTermEl.classList.add('def-term--active');

    el.querySelector('.def-sidebar-term').textContent = entry.term || '';
    el.querySelector('.def-sidebar-definition').textContent = entry.definition || '';

    const linksWrap = el.querySelector('.def-sidebar-links-wrap');
    const links = Array.isArray(entry.links) ? entry.links.filter(l => l && l.url) : [];
    if (links.length) {
      const list = document.createElement('ul');
      list.className = 'def-sidebar-links';
      links.forEach(link => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = link.url;
        a.textContent = link.text || link.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        li.appendChild(a);
        list.appendChild(li);
      });
      linksWrap.innerHTML = '<p class="def-sidebar-links-label">Go deeper</p>';
      linksWrap.appendChild(list);
    } else {
      linksWrap.innerHTML = '';
    }

    el.classList.add('def-sidebar--open');
  }

  function closeSidebar() {
    if (!sidebarEl) return;
    sidebarEl.classList.remove('def-sidebar--open');
    if (activeTermEl) { activeTermEl.classList.remove('def-term--active'); activeTermEl = null; }
  }

  function handleTermClick(e) {
    const termEl = e.target.closest ? e.target.closest('.def-term') : null;
    if (!termEl) return;
    const key = termEl.getAttribute('data-def');
    const entry = key && definitions[key];
    if (!entry) return;
    e.preventDefault();
    if (activeTermEl === termEl && sidebarEl && sidebarEl.classList.contains('def-sidebar--open')) {
      closeSidebar();
    } else {
      openSidebar(entry, termEl);
    }
  }

  function init(data) {
    definitions = data || {};
    document.addEventListener('click', handleTermClick);
  }

  if (window.__SITE_DEFINITIONS__) {
    // Baked directly into this page by the editor — works with no web server at all,
    // including opening the exported HTML file straight from disk.
    init(window.__SITE_DEFINITIONS__);
  } else if (window.__EDITOR_DEFINITIONS__) {
    init(window.__EDITOR_DEFINITIONS__);
  } else {
    fetch(base + 'data/definitions.json')
      .then(res => res.ok ? res.json() : {})
      .then(init)
      .catch(() => init({}));
  }

})();
`;
