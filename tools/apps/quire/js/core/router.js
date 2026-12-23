/**
 * Hash router. Routes are patterns like '/projects/:id'. Query strings after
 * the hash path are parsed into `query`. Hash routing works on any static host.
 */
export function createRouter(routes, { onRoute, notFound }) {
  const compiled = routes.map((r) => {
    const keys = [];
    const re = new RegExp(
      '^' +
        r.path.replace(/\/:(\w+)/g, (_, k) => {
          keys.push(k);
          return '/([^/]+)';
        }) +
        '/?$',
    );
    return { ...r, re, keys };
  });

  function parse() {
    const raw = location.hash.replace(/^#/, '') || '/home';
    const [path, qs = ''] = raw.split('?');
    const query = Object.fromEntries(new URLSearchParams(qs));
    for (const r of compiled) {
      const m = path.match(r.re);
      if (m) {
        const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        return { route: r, params, query, path };
      }
    }
    return { route: notFound, params: {}, query, path };
  }

  const handle = () => onRoute(parse());
  window.addEventListener('hashchange', handle);

  return {
    start: handle,
    go(path) {
      if (location.hash === `#${path}`) handle();
      else location.hash = path;
    },
  };
}

export const href = (path, query) => {
  const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString() : '';
  return `#${path}${qs ? `?${qs}` : ''}`;
};
