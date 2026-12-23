/**
 * "Bring your own key" mode: the browser calls Google's Gemini API directly
 * with the user's own free key, so writing help works with no Quire server or
 * account. It runs exactly the same workflows and assistive-only limits as
 * the server (supabase/functions/shared/ai/workflows.js).
 *
 * The key is stored only in this browser (localStorage) and sent only to Google.
 */
import { WORKFLOWS } from '../../supabase/functions/shared/ai/workflows.js';

const KEY = 'quire:own-ai';
export const DEFAULT_MODEL = 'gemini-3.5-flash';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export function getOwnAi() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v?.apiKey ? { apiKey: v.apiKey, model: v.model || DEFAULT_MODEL } : null;
  } catch {
    return null;
  }
}
export function setOwnAi(apiKey, model) {
  try {
    if (apiKey) localStorage.setItem(KEY, JSON.stringify({ apiKey: apiKey.trim(), model: (model || DEFAULT_MODEL).trim() }));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
}

export class DirectAiError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

async function callGemini({ apiKey, model, system, user, schema, maxOutputTokens }, { withSchema = true } = {}) {
  const generationConfig = { responseMimeType: 'application/json', maxOutputTokens };
  if (withSchema) generationConfig.responseJsonSchema = schema;
  let res;
  try {
    res = await fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig }),
    });
  } catch {
    throw new DirectAiError('Couldn’t reach Google’s AI service. Check your connection.', 'network');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || `status ${res.status}`;
    // Older models reject JSON-schema output; retry once without it (finalize() still checks the result).
    if (res.status === 400 && withSchema && /schema/i.test(msg)) return callGemini({ apiKey, model, system, user, schema, maxOutputTokens }, { withSchema: false });
    if (res.status === 400 && /api key/i.test(msg)) throw new DirectAiError('Google rejected the API key. Check it in Settings → Writing help.', 'bad_key');
    if (res.status === 404) throw new DirectAiError(`Model “${model}” wasn’t found. Check the model name in Settings → Writing help.`, 'bad_model');
    if (res.status === 429) throw new DirectAiError('Your free Gemini limit is used up for now. Try again in a minute, or tomorrow if it’s the daily limit.', 'quota');
    throw new DirectAiError(`Google’s AI service returned an error: ${msg}`, 'upstream');
  }
  if (body?.promptFeedback?.blockReason) throw new DirectAiError('Google declined this request. Try different text.', 'blocked');
  const text = (body?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  if (!text) throw new DirectAiError('The AI returned an empty answer. Try again.', 'empty');
  return { text, model: body.modelVersion || model };
}

export async function runDirect(workflowName, input = {}) {
  const own = getOwnAi();
  if (!own) throw new DirectAiError('Add your free Gemini API key in Settings → Writing help.', 'no_key');
  const wf = Object.hasOwn(WORKFLOWS, workflowName) ? WORKFLOWS[workflowName] : null;
  if (!wf) throw new DirectAiError(`Unknown workflow ${workflowName}`, 'unknown_workflow');
  const inputError = wf.validateInput(input);
  if (inputError) throw new DirectAiError(inputError, 'invalid_input');
  const { system, user } = wf.build(input);
  const r = await callGemini({ ...own, system, user, schema: wf.outputSchema, maxOutputTokens: wf.maxOutputTokens });
  let parsed;
  try {
    parsed = JSON.parse(r.text);
  } catch {
    throw new DirectAiError('The AI’s answer wasn’t in the expected format. Try again.', 'invalid_model_output');
  }
  const final = wf.finalize(parsed, input);
  if (!final.ok) throw new DirectAiError(`The AI’s answer didn’t pass Quire’s checks (${final.error}). Try again.`, 'invalid_model_output');
  return { ok: true, workflow: workflowName, model: r.model, data: final.data, usage: null, mode: 'own-key' };
}
