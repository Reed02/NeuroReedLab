/**
 * Assistive AI in the editor. Three tools, none of which writes content:
 *   - Refine: alternatives for a passage the user selected (clearer, concise, …)
 *   - Find a word: alternatives for a selected word or short phrase
 *   - I'm stuck: questions, angles and sentence openers for the current section
 * Nothing in the document changes until the user clicks "Use this", and every
 * replacement goes through insertText, so Cmd+Z undoes it.
 */
import { h, icon } from '../core/dom.js';
import { runWorkflow } from '../ai/client.js';
import { toast } from './shell.js';

const REFINE_ACTIONS = [
  ['clearer', 'Clearer'],
  ['concise', 'More concise'],
  ['formal', 'More formal'],
  ['casual', 'More relaxed'],
  ['smoother', 'Smoother flow'],
  ['grammar', 'Fix grammar & spelling'],
];
const MAX_REFINE = 1500;
const countWords = (s) => (s.trim().match(/\S+/g) || []).length;

export function createAssist({ surface, enabled, unavailableReason, getContext }) {
  let lastRange = null; // most recent selection or caret inside the surface
  let requestSeq = 0;

  // ---------- Card that shows results under the toolbar ----------
  const card = h('section', { class: 'assist-card', id: 'assist-card', hidden: true, 'aria-live': 'polite' });
  const closeCard = () => {
    requestSeq++;
    card.hidden = true;
    card.replaceChildren();
  };
  const cardShell = (title, ...body) => {
    card.hidden = false;
    card.replaceChildren(
      h('div', { class: 'assist-head' }, h('strong', {}, title), h('span', { class: 'assist-badge' }, 'AI suggestion'), h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Dismiss', on: { click: closeCard } }, icon('close', 14))),
      ...body,
    );
  };
  const loading = (title) => cardShell(title, h('p', { class: 'muted small assist-loading' }, 'Thinking…'));
  const showError = (title, err) => cardShell(title, h('p', { class: 'error-text small' }, err.message || String(err)));
  const quotaLine = (r) => (r?.usage ? h('p', { class: 'muted small assist-quota' }, `${r.usage.remaining} AI requests left today`) : null);

  // ---------- Selection tracking ----------
  function blockOf(node) {
    let n = node?.nodeType === 1 ? node : node?.parentElement;
    while (n && n.parentElement !== surface) n = n.parentElement;
    return n && n.parentElement === surface ? n : null;
  }
  function selectionInfo() {
    const sel = getSelection();
    if (!sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    if (!surface.contains(range.commonAncestorContainer)) return null;
    const text = range.toString();
    const sameBlock = blockOf(range.startContainer) === blockOf(range.endContainer);
    return { range, text, sameBlock, collapsed: range.collapsed };
  }
  function onSelectionChange() {
    const info = selectionInfo();
    if (!info) return;
    lastRange = info.range.cloneRange();
    const t = info.text.trim();
    refineBtn.disabled = !enabled || !t || !info.sameBlock || t.length > MAX_REFINE;
    wordBtn.disabled = !enabled || !t || !info.sameBlock || countWords(t) > 6 || t.length > 60;
  }

  /** Replaces `range` with `replacement` if it still contains `original`. */
  function replaceRange(range, original, replacement) {
    if (!range || !surface.contains(range.commonAncestorContainer) || range.toString() !== original) {
      toast('That text has changed since you asked. Select it again to get fresh suggestions.', { kind: 'error' });
      return false;
    }
    surface.focus({ preventScroll: true });
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand('insertText', false, replacement);
    surface.dispatchEvent(new Event('input'));
    toast('Replaced. Press Cmd+Z to undo.', { timeout: 2500 });
    return true;
  }

  const guardSelection = (maxCheck) => {
    const info = selectionInfo();
    if (!info || !info.text.trim()) return toast('Select some text first.'), null;
    if (!info.sameBlock) return toast('Select text within a single paragraph.'), null;
    if (maxCheck && !maxCheck(info.text)) return null;
    return { range: info.range.cloneRange(), text: info.text };
  };

  // ---------- Refine ----------
  async function refine(action, label) {
    const target = guardSelection((t) => (t.length > MAX_REFINE ? (toast(`Select at most ${MAX_REFINE} characters to refine.`), false) : true));
    if (!target) return;
    const seq = ++requestSeq;
    const title = `${label}: suggestions`;
    loading(title);
    const ctx = getContext(target.range.startContainer);
    try {
      const r = await runWorkflow('refine-selection', {
        text: target.text,
        action,
        context: pick({ documentType: ctx.documentType, sectionTitle: ctx.sectionTitle, audience: ctx.projectInstructions?.slice(0, 600) }),
      });
      if (seq !== requestSeq) return;
      cardShell(
        title,
        h('p', { class: 'assist-original' }, h('span', { class: 'muted small' }, 'Your text: '), target.text),
        h(
          'ol',
          { class: 'assist-options' },
          r.data.suggestions.map((s) =>
            h(
              'li',
              {},
              h('p', { class: 'assist-option-text' }, s.text),
              s.note ? h('p', { class: 'muted small' }, s.note) : null,
              h('button', { class: 'btn btn-secondary btn-sm', type: 'button', on: { click: () => replaceRange(target.range, target.text, s.text) && closeCard() } }, 'Use this'),
            ),
          ),
        ),
        quotaLine(r),
      );
    } catch (err) {
      if (seq === requestSeq) showError(title, err);
    }
  }

  // ---------- Find a word ----------
  async function findWords() {
    const target = guardSelection((t) => (countWords(t) > 6 ? (toast('Select at most 6 words. Use Refine for longer text.'), false) : true));
    if (!target) return;
    const seq = ++requestSeq;
    const title = `Alternatives for “${target.text.trim()}”`;
    loading(title);
    const block = blockOf(target.range.startContainer);
    try {
      const r = await runWorkflow('find-words', pick({ phrase: target.text.trim(), sentence: block?.textContent.trim().slice(0, 600) }));
      if (seq !== requestSeq) return;
      // Keep the user's surrounding spaces when swapping a word.
      const lead = target.text.match(/^\s*/)[0];
      const trail = target.text.match(/\s*$/)[0];
      cardShell(
        title,
        h(
          'ul',
          { class: 'assist-words' },
          r.data.alternatives.map((a) =>
            h(
              'li',
              {},
              h('button', { class: 'chip', type: 'button', on: { click: () => replaceRange(target.range, target.text, lead + a.text + trail) && closeCard() } }, a.text),
              a.nuance ? h('span', { class: 'muted small' }, a.nuance) : null,
            ),
          ),
        ),
        quotaLine(r),
      );
    } catch (err) {
      if (seq === requestSeq) showError(title, err);
    }
  }

  // ---------- I'm stuck (lives in the side panel) ----------
  const stuckOut = h('div', { class: 'stuck-out', id: 'stuck-out', 'aria-live': 'polite' });
  const stuckBtn = h('button', { class: 'btn btn-secondary btn-sm', type: 'button', id: 'stuck-btn', disabled: !enabled }, 'I’m stuck on this section');
  stuckBtn.addEventListener('mousedown', (e) => e.preventDefault());
  stuckBtn.addEventListener('click', async () => {
    const anchor = lastRange?.startContainer && surface.contains(lastRange.startContainer) ? lastRange.startContainer : surface.firstChild;
    const ctx = getContext(anchor);
    if (!ctx.sectionTitle) {
      stuckOut.replaceChildren(h('p', { class: 'muted small' }, 'Click into a section first. Help is based on the section your cursor is in.'));
      return;
    }
    const insertAt = lastRange ? lastRange.cloneRange() : null;
    stuckBtn.disabled = true;
    stuckOut.replaceChildren(h('p', { class: 'muted small' }, `Thinking about “${ctx.sectionTitle}”…`));
    try {
      const r = await runWorkflow(
        'get-unstuck',
        pick({
          sectionTitle: ctx.sectionTitle,
          documentType: ctx.documentType,
          sectionGuidance: ctx.sectionGuidance,
          brief: ctx.brief?.slice(0, 1500),
          projectInstructions: ctx.projectInstructions?.slice(0, 2000),
          sectionText: ctx.sectionText?.slice(0, 6000),
          outline: ctx.outline?.slice(0, 40).map((t) => t.slice(0, 160)),
        }),
      );
      const { questions, angles, starters } = r.data;
      stuckOut.replaceChildren(
        h('p', { class: 'assist-badge' }, 'AI prompts to help you think. Not text for your document.'),
        questions.length ? h('div', {}, h('h4', {}, 'Questions to consider'), h('ul', { class: 'stuck-list' }, questions.map((q) => h('li', {}, q)))) : null,
        angles.length ? h('div', {}, h('h4', {}, 'Possible angles'), h('ul', { class: 'stuck-list' }, angles.map((a) => h('li', {}, a)))) : null,
        starters.length
          ? h(
              'div',
              {},
              h('h4', {}, 'Sentence openers to finish yourself'),
              h(
                'ul',
                { class: 'stuck-list starters' },
                starters.map((s) =>
                  h('li', {}, h('span', {}, s), h('button', { class: 'link-btn', type: 'button', on: { mousedown: (e) => e.preventDefault(), click: () => insertStarter(s, insertAt, ctx) } }, 'Insert')),
                ),
              ),
            )
          : null,
        quotaLine(r),
      );
    } catch (err) {
      stuckOut.replaceChildren(h('p', { class: 'error-text small' }, err.message));
    } finally {
      stuckBtn.disabled = !enabled;
    }
  });

  function insertStarter(starter, range, ctx) {
    const text = starter.replace(/…$/u, '').trimEnd() + ' ';
    surface.focus({ preventScroll: true });
    const sel = getSelection();
    sel.removeAllRanges();
    if (range && surface.contains(range.startContainer)) {
      range.collapse(false);
      sel.addRange(range);
    } else if (ctx.lastBlock) {
      const r = document.createRange();
      r.selectNodeContents(ctx.lastBlock);
      r.collapse(false);
      sel.addRange(r);
    }
    document.execCommand('insertText', false, text);
    surface.dispatchEvent(new Event('input'));
  }

  const stuckPanel = h(
    'div',
    { class: 'side-block', id: 'assist-panel' },
    h('h3', {}, 'Writing help'),
    enabled
      ? h('p', { class: 'small muted' }, 'Questions and openers to get you moving. Quire’s AI won’t write sections for you.')
      : h('p', { class: 'small muted' }, unavailableReason),
    enabled ? stuckBtn : null,
    stuckOut,
  );

  // ---------- Toolbar group ----------
  const refineMenu = h(
    'div',
    { class: 'menu assist-menu', role: 'menu', hidden: true },
    REFINE_ACTIONS.map(([action, label]) =>
      h(
        'button',
        {
          class: 'menu-item',
          role: 'menuitem',
          type: 'button',
          dataset: { action },
          on: {
            mousedown: (e) => e.preventDefault(),
            click: () => {
              refineMenu.hidden = true;
              refine(action, label);
            },
          },
        },
        label,
      ),
    ),
  );
  const refineBtn = h('button', { class: 'tb-btn tb-text', type: 'button', id: 'refine-btn', title: 'Suggest alternatives for the selected text', disabled: true }, 'Refine ▾');
  refineBtn.addEventListener('mousedown', (e) => e.preventDefault());
  refineBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    refineMenu.hidden = !refineMenu.hidden;
  });
  const closeMenu = (e) => {
    if (!refineMenu.contains(e.target) && e.target !== refineBtn) refineMenu.hidden = true;
  };
  document.addEventListener('click', closeMenu);
  const wordBtn = h('button', { class: 'tb-btn tb-text', type: 'button', id: 'word-btn', title: 'Alternatives for the selected word or phrase', disabled: true }, 'Find a word');
  wordBtn.addEventListener('mousedown', (e) => e.preventDefault());
  wordBtn.addEventListener('click', findWords);

  const toolbarGroup = enabled ? [h('span', { class: 'tb-sep' }), h('div', { class: 'menu-wrap' }, refineBtn, refineMenu), wordBtn] : [];

  return {
    toolbarGroup,
    card,
    stuckPanel,
    onSelectionChange,
    destroy() {
      document.removeEventListener('click', closeMenu);
      requestSeq++;
    },
  };
}

/** Drops empty/undefined fields so the server's strict validation sees only real values. */
function pick(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)));
}
