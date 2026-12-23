/**
 * Browser side of the AI integration. The browser never holds a provider key:
 * it calls the `ai` Edge Function with the user's session, and the function
 * calls the model. Workflows are named; the server holds their prompts.
 */
import { CONFIG, isCloudConfigured } from '../config.js';
import { getClient } from '../data/auth.js';
import { getOwnAi, runDirect } from './direct.js';

export class AiError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

/** True when writing help can run: signed in (server function) or the user's own key. */
export function aiAvailable(workspace = {}) {
  return !!getOwnAi() || !!workspace.account;
}

export async function runWorkflow(workflow, input = {}) {
  // The user's own key takes priority: it's their quota and goes straight to Google.
  if (getOwnAi()) {
    try {
      return await runDirect(workflow, input);
    } catch (err) {
      throw new AiError(err.message, err.code);
    }
  }
  if (!isCloudConfigured()) throw new AiError('Add your free Gemini API key in Settings → Writing help to use this.', 'not_configured');
  const client = await getClient();
  const { data: sess } = await client.auth.getSession();
  if (!sess.session) throw new AiError('Add your free Gemini key in Settings → Writing help, or sign in.', 'signed_out');

  const { data, error } = await client.functions.invoke(CONFIG.aiFunctionName, { body: { workflow, input } });
  if (error) {
    // FunctionsHttpError carries the response; surface the server's message when there is one.
    let message = error.message;
    let code = 'request_failed';
    try {
      const body = await error.context?.json?.();
      if (body?.error) {
        message = body.error.message;
        code = body.error.code;
      }
    } catch {
      /* body wasn't JSON */
    }
    throw new AiError(message, code);
  }
  if (!data?.ok) throw new AiError(data?.error?.message || 'Unexpected response from the AI service', data?.error?.code || 'bad_response');
  return data;
}
