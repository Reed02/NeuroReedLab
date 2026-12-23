/**
 * Account and session handling (Supabase Auth, email magic link, PKCE flow).
 * Only loaded when js/config.js has Supabase credentials.
 */
import { CONFIG, isCloudConfigured, getCloudConfig } from '../config.js';

let clientPromise = null;

export function getClient() {
  if (!isCloudConfigured()) throw new Error('Supabase is not configured');
  if (!clientPromise) {
    clientPromise = import(CONFIG.supabaseJsUrl).then(({ createClient }) =>
      createClient(getCloudConfig().supabaseUrl, getCloudConfig().supabaseAnonKey, {
        auth: {
          flowType: 'pkce', // callback arrives as ?code=…, which doesn't collide with the hash router
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: 'quire-auth',
        },
      }),
    );
  }
  return clientPromise;
}

/** Returns the current session (after completing a magic-link redirect, if any). */
export async function getSession() {
  const client = await getClient();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  // Remove ?code=… from the address bar once the session exists.
  if (data.session && new URLSearchParams(location.search).has('code')) {
    history.replaceState(null, '', location.pathname + location.hash);
  }
  return data.session;
}

export async function sendMagicLink(email) {
  const client = await getClient();
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: location.origin + location.pathname },
  });
  if (error) throw error;
}

export async function signOut() {
  const client = await getClient();
  await client.auth.signOut();
}

export async function onAuthChange(fn) {
  const client = await getClient();
  return client.auth.onAuthStateChange((event, session) => fn(event, session));
}

// ----- Local-only choice (signed-out use on this device) -----
const MODE_KEY = 'quire:mode';
export const getModePreference = () => {
  try {
    return localStorage.getItem(MODE_KEY);
  } catch {
    return null;
  }
};
export const setModePreference = (mode) => {
  try {
    if (mode) localStorage.setItem(MODE_KEY, mode);
    else localStorage.removeItem(MODE_KEY);
  } catch {
    /* storage blocked: the choice simply isn't remembered */
  }
};
