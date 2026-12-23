/** Shared view building blocks. */
import { h, icon } from '../core/dom.js';
import { relativeTime } from '../core/util.js';
import { getTypeOrBlank, getFamily } from '../data/documentTypes.js';
import { href } from '../core/router.js';

export function pageHeader(title, { subtitle, actions = [], back } = {}) {
  return h(
    'header',
    { class: 'page-header' },
    h(
      'div',
      {},
      back ? h('a', { class: 'back-link', href: back.href }, icon('back', 16), back.label) : null,
      h('h1', { class: 'page-title' }, title),
      subtitle ? h('p', { class: 'page-subtitle' }, subtitle) : null,
    ),
    actions.length ? h('div', { class: 'page-actions' }, actions) : null,
  );
}

export function emptyState(title, body, action) {
  return h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, title), body ? h('p', { class: 'muted' }, body) : null, action || null);
}

export function typeBadge(typeId) {
  const t = getTypeOrBlank(typeId);
  return h('span', { class: 'badge' }, t.name);
}

/** Document row used on Home, Documents and Project pages. */
export function docRow(doc, { projectName, actions } = {}) {
  return h(
    'li',
    { class: ['doc-row', doc.archived && 'is-archived'], dataset: { docId: doc.id } },
    h(
      'a',
      { class: 'doc-row-main', href: href(`/doc/${doc.id}`) },
      h('span', { class: 'doc-row-title' }, doc.title || 'Untitled document'),
      h(
        'span',
        { class: 'doc-row-meta' },
        typeBadge(doc.typeId),
        projectName ? h('span', { class: 'meta-item' }, projectName) : null,
        h('span', { class: 'meta-item' }, `${doc.wordCount || 0} words`),
        h('span', { class: 'meta-item' }, `Edited ${relativeTime(doc.updatedAt)}`),
        doc.archived ? h('span', { class: 'badge badge-muted' }, 'Archived') : null,
      ),
    ),
    actions ? h('div', { class: 'doc-row-actions' }, actions) : null,
  );
}

export function familyName(familyId) {
  return getFamily(familyId)?.name ?? '';
}

/** A small menu button. items: [{label, onSelect, danger}] */
export function menuButton(label, items) {
  const menu = h(
    'div',
    { class: 'menu', role: 'menu', hidden: true },
    items.map((it) =>
      h(
        'button',
        {
          class: ['menu-item', it.danger && 'danger'],
          role: 'menuitem',
          type: 'button',
          on: {
            click: (e) => {
              e.stopPropagation();
              close();
              it.onSelect();
            },
          },
        },
        it.label,
      ),
    ),
  );
  const btn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': label, 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, icon('more', 18));
  const wrap = h('div', { class: 'menu-wrap' }, btn, menu);
  const onDoc = (e) => {
    if (!wrap.contains(e.target)) close();
  };
  function close() {
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', onDoc);
  }
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = menu.hidden;
    document.querySelectorAll('.menu').forEach((m) => (m.hidden = true));
    menu.hidden = !opening;
    btn.setAttribute('aria-expanded', String(opening));
    if (opening) document.addEventListener('click', onDoc);
  });
  return wrap;
}
