/** Research: search real scholarly records (Crossref, or OpenAlex with a free key) and save them. */
import { h, icon } from '../../core/dom.js';
import { searchCrossref, searchOpenAlex, normaliseDoi } from '../../research/sources.js';
import { pageHeader, emptyState } from '../components.js';
import { saveFound } from '../referenceDialogs.js';

export async function render({ el, repo, query, go }) {
  const settings = await repo.settings.get();
  const projects = await repo.projects.list();
  const hasOpenAlex = !!settings.openAlexKey;

  const q = h('input', { type: 'search', class: 'input', id: 'research-q', placeholder: 'Topic, title or keywords', 'aria-label': 'Search scholarly works', autocomplete: 'off' });
  q.value = query.q || '';
  const source = h('select', { class: 'input', id: 'research-source', 'aria-label': 'Source' }, h('option', { value: 'crossref' }, 'Crossref'), h('option', { value: 'openalex', disabled: !hasOpenAlex }, hasOpenAlex ? 'OpenAlex' : 'OpenAlex (add key in Settings)'));
  source.value = hasOpenAlex && settings.researchSource === 'openalex' ? 'openalex' : 'crossref';
  const fromYear = h('input', { type: 'number', class: 'input', id: 'research-year', placeholder: 'From year', min: 1800, max: 2100, 'aria-label': 'From year' });
  const oaOnly = h('input', { type: 'checkbox', id: 'research-oa' });
  const oaLabel = h('label', { class: 'check', for: 'research-oa' }, oaOnly, h('span', {}, 'Open access only'));
  const saveTo = h('select', { class: 'input', id: 'research-project', 'aria-label': 'Save to project' }, h('option', { value: '' }, 'Save to: no project'), projects.map((p) => h('option', { value: p.id }, `Save to: ${p.name}`)));
  if (query.project) saveTo.value = query.project;
  const results = h('ol', { class: 'research-results', id: 'research-results' });
  const status = h('p', { class: 'muted small', id: 'research-status', 'aria-live': 'polite' });
  const more = h('button', { class: 'btn btn-secondary', hidden: true, on: { click: () => run(page + 1) } }, 'Load more');
  let page = 0;
  let savedDois = new Set();

  const syncOa = () => (oaLabel.hidden = source.value !== 'openalex');
  source.addEventListener('change', () => {
    syncOa();
    repo.settings.update({ researchSource: source.value });
  });
  syncOa();

  async function run(nextPage = 0) {
    const text = q.value.trim();
    if (!text) return q.focus();
    page = nextPage;
    if (page === 0) results.replaceChildren();
    status.textContent = `Searching ${source.value === 'openalex' ? 'OpenAlex' : 'Crossref'}…`;
    more.hidden = true;
    savedDois = new Set((await repo.references.list()).map((r) => normaliseDoi(r.doi || '')).filter(Boolean));
    try {
      const opts = { page, rows: 20, fromYear: parseInt(fromYear.value, 10) || undefined };
      const res = source.value === 'openalex' ? await searchOpenAlex(text, { ...opts, openAccessOnly: oaOnly.checked, apiKey: settings.openAlexKey }) : await searchCrossref(text, opts);
      results.append(...res.results.map(resultItem));
      const shown = results.children.length;
      status.textContent = shown ? `Showing ${shown} of about ${res.total.toLocaleString()} records from ${res.source}.` : `No results from ${res.source}. Try different keywords.`;
      more.hidden = shown >= res.total || !res.results.length;
    } catch (err) {
      status.textContent = err.message;
      status.classList.add('error-text');
      return;
    }
    status.classList.remove('error-text');
  }

  function resultItem(r) {
    const saved = r.doi && savedDois.has(r.doi);
    const btn = h('button', { class: 'btn btn-secondary btn-sm', type: 'button', disabled: saved }, saved ? 'Saved' : 'Save to references');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const ok = await saveFound({ repo, record: r, projectId: saveTo.value || null });
      if (ok) {
        btn.textContent = 'Saved';
        if (r.doi) savedDois.add(r.doi);
      } else btn.disabled = false;
    });
    const authors = r.authors.slice(0, 3).map((a) => [a.given, a.family].filter(Boolean).join(' ')).join(', ') + (r.authors.length > 3 ? ' et al.' : '');
    return h(
      'li',
      { class: 'research-item' },
      h('h3', { class: 'research-title' }, r.title),
      h('p', { class: 'muted small' }, [authors, r.year, r.containerTitle].filter(Boolean).join(' · ')),
      h(
        'div',
        { class: 'doc-row-meta' },
        r.citedByCount != null ? h('span', { class: 'meta-item' }, `Cited by ${r.citedByCount.toLocaleString()}`) : null,
        r.doi ? h('a', { class: 'link meta-item', href: `https://doi.org/${r.doi}`, target: '_blank', rel: 'noopener' }, `doi:${r.doi}`) : null,
        r.openAccessUrl ? h('a', { class: 'link meta-item', href: r.openAccessUrl, target: '_blank', rel: 'noopener' }, 'Free full text') : null,
      ),
      r.abstract ? h('details', { class: 'research-abstract' }, h('summary', { class: 'small' }, 'Abstract'), h('p', { class: 'small' }, r.abstract)) : null,
      h('div', { class: 'research-actions' }, btn),
    );
  }

  el.replaceChildren(
    h(
      'div',
      { class: 'page' },
      pageHeader('Research', {
        subtitle: 'Search published scholarly records and save them to your references. Results come straight from the source; nothing here is AI-generated.',
        actions: [h('a', { class: 'btn btn-ghost', href: '#/references' }, icon('references', 16), 'Your references')],
      }),
      h(
        'form',
        { class: 'research-form', on: { submit: (e) => (e.preventDefault(), run(0)) } },
        h('div', { class: 'filters' }, q, h('button', { class: 'btn btn-primary', type: 'submit', id: 'research-go' }, 'Search')),
        h('div', { class: 'filters' }, source, fromYear, oaLabel, saveTo),
      ),
      status,
      results,
      more,
      h(
        'p',
        { class: 'method-note small' },
        'Crossref is the registry of DOIs and needs no account. OpenAlex adds abstracts and open-access links and needs a free API key from openalex.org (Settings → Research).',
      ),
    ),
  );
  if (q.value) run(0);
  else q.focus();
}
