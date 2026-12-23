/**
 * Deployment configuration.
 *
 * Out of the box Quire runs entirely in the browser: no account, no server,
 * nothing to configure. Each person's work is stored in their own browser.
 *
 * Optional sync: someone who runs their own Supabase project (see SETUP.md)
 * can either bake its URL and publishable key in here before deploying, or
 * enter them in Settings → Account, which stores them in that browser only.
 *
 * The publishable (anon) key is designed to be public: it only grants what the
 * row-level-security policies allow a signed-in user to do with their own rows.
 * NEVER put a secret/service-role key or any AI provider key in this file.
 */
export const CONFIG = Object.freeze({
  supabaseUrl: '', // e.g. 'https://abcdefghijklmnop.supabase.co'
  supabaseAnonKey: '', // Settings → API Keys → publishable key (sb_publishable_…)
  aiFunctionName: 'ai',
  // Pinned client version, loaded from a CDN only when sync is configured.
  supabaseJsUrl: 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm',
});

const LOCAL_KEY = 'quire:cloud';

/** Sync settings entered in Settings → Account (this browser only). */
export function getLocalCloudConfig() {
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
    return v?.supabaseUrl && v?.supabaseAnonKey ? v : null;
  } catch {
    return null;
  }
}

export function setLocalCloudConfig(supabaseUrl, supabaseAnonKey) {
  try {
    if (supabaseUrl && supabaseAnonKey) localStorage.setItem(LOCAL_KEY, JSON.stringify({ supabaseUrl: supabaseUrl.trim().replace(/\/+$/, ''), supabaseAnonKey: supabaseAnonKey.trim() }));
    else localStorage.removeItem(LOCAL_KEY);
  } catch {
    /* storage blocked */
  }
}

/** Effective sync settings: baked-in config first, then this browser's. */
export function getCloudConfig() {
  if (CONFIG.supabaseUrl && CONFIG.supabaseAnonKey) return { supabaseUrl: CONFIG.supabaseUrl, supabaseAnonKey: CONFIG.supabaseAnonKey, source: 'config' };
  const local = getLocalCloudConfig();
  return local ? { ...local, source: 'browser' } : null;
}

export const isCloudConfigured = () => !!getCloudConfig();
