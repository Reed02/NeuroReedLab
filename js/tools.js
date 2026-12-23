/* ============================================================
   tools.js — Renders the tool cards on tools.html
   ============================================================
   HOW TO ADD A NEW TOOL:
   1. Put the app in tools/apps/my-tool/index.html
   2. Copy a page like tools/kitchen.html to tools/my-tool.html
      and change the text
   3. Add an entry to data/tools.json with the slug, name, cat
      (the group it goes under), desc and runs (true or false)
   ============================================================ */

(function () {
  const list = document.getElementById('tools-list');
  if (!list) return;

  fetch('data/tools.json')
    .then(r => r.json())
    .then(tools => {
      const groups = [...new Set(tools.map(t => t.cat))];
      list.innerHTML = groups.map(g => {
        const cards = tools.filter(t => t.cat === g).map(t => `
          <article class="tool-card">
            <h3><a href="tools/${t.slug}.html">${t.name}</a></h3>
            <p>${t.desc}</p>
            <div class="tool-links">
              <a href="tools/${t.slug}.html">How it works</a>
              ${t.runs ? `<a class="tool-go" href="tools/apps/${t.slug}/index.html" target="_blank" rel="noopener" aria-label="Run ${t.name}">Run it</a>` : ''}
            </div>
          </article>`).join('');
        return `<section><h2>${g}</h2><div class="tools-grid">${cards}</div></section>`;
      }).join('');
    })
    .catch(() => { list.innerHTML = '<p class="tool-note">Could not load the tools. Try refreshing the page.</p>'; });
})();
