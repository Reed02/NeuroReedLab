/* =====================================================================
   07 — "Link CSS / JS to this page", the Navbar Manager (HTML navs and
   JS nav-injector files like nav.js), and the Help modal.
   ===================================================================== */
const {
  linkFilesPanel, linkFilesCurName, linkFilesList, linkFilesCancelBtn, linkFilesApplyBtn,
  navbarPanel, navHelpToggle, navHelpBox, navScanBtn, navDetectedList, navEditStep, navEditStepTitle, navbarSubtitle, navbarList,
  navbarAddCustomBtn, navbarCancelBtn, navbarApplyBtn, navNewJsPath, navSrcNewJsBtn,
  helpModal, helpCloseBtn, helpTabs, helpBody,
} = ui;

const titleCase = name => name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

/* ---------- SITE_BASE + placeholders for JS nav injectors ---------- */
// Makes sure the page sets window.SITE_BASE (e.g. "../../") so a shared nav.js resolves its
// links from any folder depth. Updates an existing SITE_BASE script instead of adding another.
function ensureSiteBaseScript(doc, baseDir) {
  let script = [...doc.querySelectorAll('script:not([src])')].find(s => /window\.SITE_BASE\s*=/.test(s.textContent));
  if (!script) {
    script = doc.createElement('script');
    doc.body.insertBefore(script, doc.getElementById('navbar') || doc.getElementById('footer') || doc.body.firstChild);
  }
  script.textContent = `window.SITE_BASE = "${siteBaseFor(baseDir)}";`;
}
const injectorTargetIds = jsText => [...new Set([...jsText.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]))];
function ensureInjectorPlaceholders(doc, injectorPath) {
  injectorTargetIds(files[injectorPath].text || '').forEach(id => {
    if (doc.getElementById(id)) return;
    const div = doc.createElement('div');
    div.id = id;
    if (/footer/i.test(id)) doc.body.insertBefore(div, doc.body.querySelector('script')); // footers go last (before scripts)
    else doc.body.insertBefore(div, doc.body.firstChild);
  });
}

/* ---------- Link CSS / JS panel ---------- */
linkFilesBtn.addEventListener('click', () => {
  if (!hasHtmlOpen()) return;
  linkFilesCurName.textContent = openPath;
  const linked = getLinkedProjectFiles(openPath);
  const candidates = filesOfKind('css', 'js');
  linkFilesList.innerHTML = candidates.length ? '' : '<p class="hint">No CSS or JS files in this project yet — create one with "+ New File".</p>';
  candidates.forEach(path => {
    const row = document.createElement('label');
    row.className = 'modalRow';
    const cb = Object.assign(document.createElement('input'), { type: 'checkbox', checked: linked.has(path) });
    cb.dataset.path = path;
    const label = document.createElement('span');
    label.className = 'pathLabel wide';
    label.textContent = (files[path].kind === 'css' ? '◈ ' : '◇ ') + path;
    row.append(cb, label);
    linkFilesList.appendChild(row);
  });
  openModal(linkFilesPanel);
});
linkFilesCancelBtn.addEventListener('click', () => closeModal(linkFilesPanel));
linkFilesApplyBtn.addEventListener('click', () => {
  if (!hasHtmlOpen()) return;
  const page = openPath, baseDir = dirOf(page), doc = parseHtml(files[page].text);
  const checked = new Set([...linkFilesList.querySelectorAll('input:checked')].map(cb => cb.dataset.path));
  // Existing tags stay where they are (script order matters!) — only unchecked ones are removed.
  const present = new Set();
  doc.querySelectorAll('link[rel~="stylesheet"][href], script[src]').forEach(el => {
    const p = resolvePath(baseDir, el.getAttribute('href') || el.getAttribute('src'));
    if (!p || !files[p]) return;
    if (checked.has(p)) present.add(p); else el.remove();
  });
  [...checked].filter(p => !present.has(p)).forEach(p => {
    if (files[p].kind === 'css') { const l = doc.createElement('link'); l.rel = 'stylesheet'; l.setAttribute('href', relPath(baseDir, p)); doc.head.appendChild(l); }
    else { const s = doc.createElement('script'); s.setAttribute('src', relPath(baseDir, p)); doc.body.appendChild(s); }
  });
  pageLinkedAssets[page] = new Set(checked);
  const injectors = [...checked].filter(p => findJsNavInjectors().includes(p));
  injectors.forEach(p => ensureInjectorPlaceholders(doc, p));
  if (injectors.length) ensureSiteBaseScript(doc, baseDir);
  setFileText(page, serializeDoc(doc));
  if (openMode === 'code') codeTextarea.value = files[page].text;
  buildPreview(page);
  closeModal(linkFilesPanel);
  setStatus('Updated links for ' + page + (injectors.length ? ' — added nav/footer placeholders and window.SITE_BASE for the nav script.' : ''));
});

/* ---------- JS nav injector utilities ---------- */
// A nav injector is a .js file holding the navbar HTML in a template literal and injecting it
// into every page. Files the editor creates carry this marker so detection doesn't rely on guesswork:
const NAV_MARKER = '@editor-nav';

/* Finds the navbar template literal: `const navHTML = \`...\`` (name containing nav/header/menu). */
function extractNavTemplate(jsText) {
  const re = /(const|let|var)\s+(\w+)\s*=\s*`/g;
  let m;
  while ((m = re.exec(jsText))) {
    if (!/(nav|header|menu)/i.test(m[2])) continue;
    const start = m.index + m[0].length;
    let depth = 0;
    for (let i = start; i < jsText.length; i++) {
      const c = jsText[i];
      if (c === '\\') { i++; continue; }
      if (c === '`' && depth === 0) return { content: jsText.slice(start, i), start, end: i, varName: m[2] };
      if (c === '$' && jsText[i + 1] === '{') { depth++; i++; continue; }
      if (c === '}' && depth > 0) depth--;
    }
  }
  return null;
}
function isJsNavInjector(jsText) {
  if (!extractNavTemplate(jsText)) return false;
  return jsText.includes(NAV_MARKER) || (/(outerHTML|innerHTML)\s*=|insertAdjacentHTML/.test(jsText) && /<(nav|ul)\b/i.test(jsText));
}
const findJsNavInjectors = () => filesOfKind('js').filter(p => memoByText('injector', p, isJsNavInjector));

/* ${...} expressions inside the template can't go through an HTML parser, so they're swapped
   for tokens (__edx0__, __edx1__…) first and put back exactly as they were afterwards. */
function protectExprs(content) {
  const exprs = [];
  const html = content.replace(/\$\{([^{}]*)\}/g, (m, e) => '__edx' + (exprs.push(e) - 1) + '__');
  return { html, exprs };
}
const restoreExprs = (html, exprs) => html.replace(/__edx(\d+)__(="")?/g, (m, i) => '${' + exprs[+i] + '}');
const isBaseExpr = e => /^\s*(BASE|base|window\.SITE_BASE|SITE_BASE)\s*$/.test(e || '');
/* Text that is safe inside both HTML and a JS template literal. */
const tplSafe = s => escHtml(s).replace(/`/g, '&#96;').replace(/\$\{/g, '&#36;{');

function parseJsNavRows(templateContent) {
  const { html, exprs } = protectExprs(templateContent);
  const ul = parseHtml('<body>' + html + '</body>').querySelector('ul');
  if (!ul) return [];
  return [...ul.querySelectorAll(':scope > li')].map(li => {
    const a = li.querySelector(':scope > a');
    let href = a ? a.getAttribute('href') || '#' : '#', target = '';
    const tok = href.match(/^__edx(\d+)__(.*)$/);
    if (tok && isBaseExpr(exprs[+tok[1]])) target = resolvePath('', tok[2]) || '';
    else if (!isExternalRef(href) && !href.startsWith('#') && !href.includes('__edx')) target = resolvePath('', href) || '';
    return {
      key: 'r' + (navbarRowSeq++), liHTML: li.outerHTML,
      label: a ? a.textContent.replace(/▾/g, '').trim() : 'Item',
      target, customHref: target ? '' : restoreExprs(href, exprs), included: true,
    };
  }).map(r => Object.assign(r, { exprs }));
}
/* Changes a link's visible text but keeps child elements (like a ▾ dropdown arrow). */
function setLinkLabel(a, label) {
  const textNode = [...a.childNodes].find(n => n.nodeType === 3 && n.data.trim());
  if (textNode) textNode.data = label; else a.prepend(label);
}
function buildJsNavLiBlock(rows, hasIsActive) {
  return rows.filter(r => r.included).map(row => {
    const label = (row.label || 'Link').trim();
    const href = row.target ? '${BASE}' + resolvePath('', row.target) : (row.customHref || '#');
    if (row.liHTML) { // keep the existing item (and any dropdown inside it)
      const li = parseHtml('<ul>' + row.liHTML + '</ul>').querySelector('li'), a = li.querySelector(':scope > a');
      if (a && row._modified) { a.setAttribute('href', href); setLinkLabel(a, label.replace(/`/g, "'").replace(/\$\{/g, '$ {')); }
      return '        ' + restoreExprs(li.outerHTML, row.exprs || []);
    }
    const active = hasIsActive && row.target ? ` \${isActive('${baseName(row.target)}')}` : '';
    return `        <li><a href="${href.replace(/"/g, '&quot;')}"${active}>${tplSafe(label)}</a></li>`;
  }).join('\n');
}
/* Replaces the contents of the first top-level <ul> (nested dropdown <ul>s are handled correctly). */
function patchJsNavUl(content, newLiBlock) {
  const open = content.search(/<ul\b/i);
  if (open === -1) return content;
  const innerStart = content.indexOf('>', open) + 1, tagRe = /<(\/?)ul\b[^>]*>/gi;
  tagRe.lastIndex = innerStart;
  let depth = 1, m;
  while ((m = tagRe.exec(content))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return content.slice(0, innerStart) + '\n' + newLiBlock + '\n      ' + content.slice(m.index);
  }
  return content;
}
function patchJsFile(jsPath, newTemplateContent) {
  const f = files[jsPath], tpl = extractNavTemplate(f.text || '');
  if (!tpl) return;
  setFileText(jsPath, f.text.slice(0, tpl.start) + newTemplateContent + f.text.slice(tpl.end));
  if (openPath === jsPath && openMode === 'code') codeTextarea.value = files[jsPath].text;
}

/* ---------- Navbar Manager ---------- */
let navbarRows = [], navbarRowSeq = 0;
let navEdit = null; // { mode: 'js'|'html', path }

navHelpToggle.addEventListener('click', () => show(navHelpBox, navHelpBox.style.display === 'none'));

function scanAndRenderNavbars() {
  navDetectedList.innerHTML = '';
  const injectors = new Set(findJsNavInjectors()), items = [];
  htmlPaths().forEach(path => {
    if (!readDoc(path).querySelector('nav')) return;
    if ([...getLinkedProjectFiles(path)].some(p => injectors.has(p))) return; // edit its nav.js instead
    items.push({ type: 'html', path, desc: 'HTML nav inside ' + path });
  });
  injectors.forEach(path => items.push({ type: 'js', path, desc: 'JS injector — one edit updates every page that loads it' }));
  if (!items.length) {
    navDetectedList.innerHTML = '<p class="hint">No navbars found yet. Open your project folder, then scan again — or create a nav.js below.</p>';
    return;
  }
  items.forEach(item => {
    const row = document.createElement('div');
    row.className = 'navDetectedItem';
    row.innerHTML = `<span class="navDetectedType">${item.type === 'js' ? 'JS injector' : 'HTML nav'}</span><span class="navDetectedLabel"></span><button>Edit</button>`;
    row.children[1].textContent = item.path; row.children[1].title = item.desc;
    row.children[2].addEventListener('click', () => item.type === 'js' ? editJsNav(item.path) : editHtmlNav(item.path));
    navDetectedList.appendChild(row);
  });
}
navScanBtn.addEventListener('click', scanAndRenderNavbars);

function showNavEditor(title, subtitleHtml) {
  show(navEditStep, true);
  navEditStepTitle.textContent = title;
  navbarSubtitle.innerHTML = subtitleHtml;
  renderNavbarRows();
  navEditStep.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function editJsNav(path) {
  const tpl = extractNavTemplate(files[path].text || '');
  navEdit = { mode: 'js', path };
  navbarRows = tpl ? parseJsNavRows(tpl.content) : [];
  showNavEditor('Editing JS nav: ' + path, 'Changes write back to <strong>' + escHtml(path) + '</strong> — every page that loads it updates.');
}
function editHtmlNav(path) {
  const baseDir = dirOf(path), nav = readDoc(path).querySelector('nav');
  navEdit = { mode: 'html', path };
  const ul = nav && (nav.querySelector(':scope > ul') || nav.querySelector('ul'));
  navbarRows = ul ? [...ul.querySelectorAll(':scope > li')].map(li => {
    const a = li.querySelector(':scope > a'), href = a ? a.getAttribute('href') || '#' : '#';
    const resolved = resolveToFile(baseDir, href), isPage = resolved && files[resolved] && files[resolved].kind === 'html' && !href.includes('#');
    return { key: 'r' + (navbarRowSeq++), liHTML: li.outerHTML, label: a ? a.textContent.replace(/▾/g, '').trim() : 'Item', target: isPage ? resolved : '', customHref: isPage ? '' : href, included: true };
  }) : [];
  showNavEditor('Editing HTML nav: ' + path, 'Use ↑/↓ to reorder. Existing dropdowns and everything else inside the &lt;nav&gt; are kept.');
}
function openNavbarPanel() {
  show(navEditStep, false);
  openModal(navbarPanel);
  scanAndRenderNavbars();
  const f = openPath && files[openPath];
  if (!f) return;
  if (f.kind === 'js' && findJsNavInjectors().includes(openPath)) editJsNav(openPath);
  else if (f.kind === 'html') {
    const inj = [...getLinkedProjectFiles(openPath)].find(p => findJsNavInjectors().includes(p));
    if (inj) editJsNav(inj); else if (readDoc(openPath).querySelector('nav')) editHtmlNav(openPath);
  }
}
navbarBtn.addEventListener('click', openNavbarPanel);
navToolbarBtn.addEventListener('click', openNavbarPanel);

function renderNavbarRows() {
  const pages = htmlPaths();
  navbarList.innerHTML = navbarRows.length ? '' : '<p class="hint">No items yet. Click "+ Add a link to the navbar" below.</p>';
  navbarRows.forEach((row, idx) => {
    const r = document.createElement('div');
    r.className = 'modalRow';
    const cb = Object.assign(document.createElement('input'), { type: 'checkbox', checked: row.included });
    cb.addEventListener('change', () => { row.included = cb.checked; });
    const label = Object.assign(document.createElement('input'), { type: 'text', value: row.label, placeholder: 'Label shown in nav' });
    label.style.flex = '1.3';
    label.addEventListener('input', () => { row.label = label.value; row._modified = true; });
    const sel = document.createElement('select');
    sel.className = 'navTargetSelect';
    sel.add(new Option('Custom URL', ''));
    pages.forEach(p => sel.add(new Option(p, p)));
    sel.value = row.target || '';
    const href = Object.assign(document.createElement('input'), { type: 'text', value: row.customHref || '', placeholder: 'https:// or #section' });
    show(href, !row.target);
    href.addEventListener('input', () => { row.customHref = href.value; row._modified = true; });
    sel.addEventListener('change', () => { row.target = sel.value; row._modified = true; show(href, !row.target); });
    const mk = (text, cls, disabled, fn) => { const b = Object.assign(document.createElement('button'), { textContent: text, className: cls, disabled }); b.addEventListener('click', fn); return b; };
    const swap = j => { [navbarRows[idx], navbarRows[j]] = [navbarRows[j], navbarRows[idx]]; renderNavbarRows(); };
    r.append(cb, label, sel, href,
      mk('↑', 'rowBtn', idx === 0, () => swap(idx - 1)),
      mk('↓', 'rowBtn', idx === navbarRows.length - 1, () => swap(idx + 1)),
      mk('✕', 'rowBtn danger', false, () => { navbarRows.splice(idx, 1); renderNavbarRows(); }));
    navbarList.appendChild(r);
  });
}
navbarAddCustomBtn.addEventListener('click', () => {
  navbarRows.push({ key: 'r' + (navbarRowSeq++), liHTML: null, label: 'New Link', target: '', customHref: '#', included: true, _modified: true });
  renderNavbarRows();
});
navbarCancelBtn.addEventListener('click', () => closeModal(navbarPanel));

navbarApplyBtn.addEventListener('click', () => {
  if (!navEdit || !files[navEdit.path]) return;
  const { mode, path } = navEdit;
  if (mode === 'js') {
    const tpl = extractNavTemplate(files[path].text || '');
    if (!tpl) return;
    patchJsFile(path, patchJsNavUl(tpl.content, buildJsNavLiBlock(navbarRows, tpl.content.includes('isActive'))));
    setStatus('JS nav saved — every page using ' + path + ' shows the change.');
  } else {
    const baseDir = dirOf(path), doc = parseHtml(files[path].text);
    let nav = doc.querySelector('nav');
    if (!nav) { nav = doc.createElement('nav'); nav.className = 'site-nav'; doc.body.insertBefore(nav, doc.body.firstChild); }
    let ul = nav.querySelector(':scope > ul') || nav.querySelector('ul');
    if (!ul) { ul = doc.createElement('ul'); nav.appendChild(ul); }
    ul.replaceChildren(...navbarRows.filter(r => r.included).map(row => {
      const label = (row.label || 'Link').trim();
      const href = row.target ? relPath(baseDir, row.target) : ((row.customHref || '').trim() || '#');
      let li;
      if (row.liHTML) {
        const tpl = doc.createElement('template');
        tpl.innerHTML = row.liHTML;
        li = tpl.content.firstElementChild;
        const a = li.querySelector(':scope > a');
        if (a && row._modified) { a.setAttribute('href', href); setLinkLabel(a, label); }
      } else {
        li = doc.createElement('li');
        const a = doc.createElement('a');
        a.setAttribute('href', href); a.textContent = label;
        li.appendChild(a);
      }
      return li;
    }));
    setFileText(path, serializeDoc(doc));
    if (openMode === 'code' && openPath === path) codeTextarea.value = files[path].text;
    setStatus('Navbar saved to ' + path + '.');
  }
  if (currentPreviewPath) buildPreview(currentPreviewPath);
  closeModal(navbarPanel);
});

/* ---------- Create a new nav.js ---------- */
function generateNavJsTemplate(items) {
  const lis = items.map(({ href, label }) => `        <li><a href="\${BASE}${href}" \${isActive('${baseName(href)}')}>${tplSafe(label)}</a></li>`).join('\n');
  return `/* ============================================================
   nav.js — Shared navbar & footer injector   (${NAV_MARKER})
   ============================================================
   Each HTML page has:
     <script>window.SITE_BASE = "";</script>   <- "../" per folder level
     <div id="navbar"></div>                     <- navbar goes here
     <div id="footer"></div>                     <- footer goes here
     <script src="js/nav.js"></script>

   Link hrefs below are root-relative ("about.html", "blog/post.html").
   window.SITE_BASE tells this script how far the current page is from
   the site root. The editor sets it automatically when you create a
   page or link nav.js to one, so you normally never touch it.
   ============================================================ */
(function () {
  const BASE = window.SITE_BASE || '';

  /* Marks the link for the current page as active */
  const page = window.location.pathname.split('/').pop() || 'index.html';
  function isActive(href) { return page === href ? 'class="active"' : ''; }

  const navHTML = \`
    <nav class="navbar" id="site-navbar">
      <a href="\${BASE}index.html" class="logo">My Site</a>
      <ul class="nav-links">
${lis}
      </ul>
    </nav>
  \`;

  const footerHTML = \`
    <footer class="footer">
      <div class="footer-copy">&copy; \${new Date().getFullYear()} My Site</div>
    </footer>
  \`;

  const navEl = document.getElementById('navbar');
  const footerEl = document.getElementById('footer');
  if (navEl) navEl.outerHTML = navHTML;
  if (footerEl) footerEl.outerHTML = footerHTML;
})();
`;
}
navSrcNewJsBtn.addEventListener('click', async () => {
  const name = (navNewJsPath.value.trim() || 'js/nav.js').replace(/^\/+/, '');
  if (files[name] && !await uiConfirm('File exists', name + ' already exists — overwrite it?', 'Overwrite', true)) return;
  const text = generateNavJsTemplate(htmlPaths().map(p => ({ href: p, label: titleCase(baseName(p)) })));
  files[name] ? setFileText(name, text) : putFile(name, { kind: 'js', text });
  renderTree(); updateToolbarState();
  setStatus('Created ' + name + ' — use "Link CSS / JS" on each page to attach it.');
  scanAndRenderNavbars();
  editJsNav(name);
});

/* ---------- Help modal ---------- */
helpBtn.addEventListener('click', () => openModal(helpModal));
helpCloseBtn.addEventListener('click', () => closeModal(helpModal));
helpTabs.querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => {
  helpTabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
  helpBody.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== btn.dataset.tab; });
}));
