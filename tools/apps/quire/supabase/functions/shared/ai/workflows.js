// Registry of AI workflows. This plain-JavaScript file is the single source of
// truth, shared by the `ai` Edge Function (server, Deno) and by the browser
// when a user brings their own Gemini key (js/ai/direct.js).
//
// Quire's AI is assistive only (product decision, 2026-12-16): it polishes
// text the user selected, offers word alternatives, and helps the user think
// when stuck. There is deliberately no workflow that drafts content. Length
// and word limits are enforced here in code by finalize(), not only requested
// in prompts: output that breaks them is dropped before it reaches the user.
//
// Each workflow: validateInput(input) → error|null; build(input) → {system,user};
// outputSchema (JSON schema); finalize(output, input) → {ok,data}|{ok:false,error}; maxOutputTokens.

import * as connectionTest from "./prompts/connection-test.js";
import * as refine from "./prompts/refine-selection.js";
import * as findWords from "./prompts/find-words.js";
import * as unstuck from "./prompts/get-unstuck.js";
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v, max, { required = false, min = 1 } = {}) => {
  if (v === void 0 || v === null || v === "") return required ? `is required` : null;
  if (typeof v !== "string") return "must be text";
  if (v.trim().length < min) return "is too short";
  if (v.length > max) return `must be at most ${max} characters`;
  return null;
};
const words = (s) => (s.trim().match(/\S+/g) ?? []).length;
const onlyKeys = (o, keys) => Object.keys(o).find((k) => !keys.includes(k));
const strictObject = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false
});
const stringArray = (itemProps) => ({ type: "array", items: strictObject(itemProps) });
const normalise = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
const REFINE_MAX_INPUT = 1500;
const LENGTH_FACTOR = { clearer: 1.3, concise: 1, formal: 1.3, casual: 1.3, smoother: 1.25, grammar: 1.15 };
const refineSelection = {
  validateInput(input) {
    if (!isObj(input)) return "input must be an object";
    const extra = onlyKeys(input, ["text", "action", "context"]);
    if (extra) return `unexpected field "${extra}"`;
    const e = str(input.text, REFINE_MAX_INPUT, { required: true, min: 2 });
    if (e) return `text ${e}`;
    if (typeof input.action !== "string" || !Object.hasOwn(refine.ACTIONS, input.action)) return `action must be one of ${Object.keys(refine.ACTIONS).join(", ")}`;
    if (input.context !== void 0) {
      if (!isObj(input.context)) return "context must be an object";
      const c = input.context;
      const bad = onlyKeys(c, ["documentType", "sectionTitle", "audience"]);
      if (bad) return `unexpected context field "${bad}"`;
      for (const [k, max] of [["documentType", 80], ["sectionTitle", 160], ["audience", 600]]) {
        const ce = str(c[k], max);
        if (ce) return `context.${k} ${ce}`;
      }
    }
    return null;
  },
  build: (input) => refine.build(input),
  outputSchema: strictObject({ suggestions: stringArray({ text: { type: "string" }, note: { type: "string" } }) }),
  finalize(output, input) {
    const { text, action } = input;
    if (!isObj(output) || !Array.isArray(output.suggestions)) return { ok: false, error: "expected suggestions" };
    const limit = Math.ceil(text.length * LENGTH_FACTOR[action]) + (action === "concise" ? 0 : 40);
    const seen = /* @__PURE__ */ new Set([normalise(text)]);
    const suggestions = [];
    for (const s of output.suggestions) {
      if (!isObj(s) || typeof s.text !== "string" || !s.text.trim()) continue;
      const t = s.text.trim();
      if (t.length > limit) continue;
      if (seen.has(normalise(t))) continue;
      seen.add(normalise(t));
      suggestions.push({ text: t, note: typeof s.note === "string" ? s.note.trim().slice(0, 160) : "" });
      if (suggestions.length === 3) break;
    }
    if (!suggestions.length) return { ok: false, error: "no usable suggestions within the length limit" };
    return { ok: true, data: { suggestions } };
  },
  maxOutputTokens: 2048
};
const findWordsWorkflow = {
  validateInput(input) {
    if (!isObj(input)) return "input must be an object";
    const extra = onlyKeys(input, ["phrase", "sentence"]);
    if (extra) return `unexpected field "${extra}"`;
    const e = str(input.phrase, 60, { required: true });
    if (e) return `phrase ${e}`;
    if (words(input.phrase) > 6) return "phrase must be at most 6 words; use Refine for longer text";
    const se = str(input.sentence, 600);
    if (se) return `sentence ${se}`;
    return null;
  },
  build: (input) => findWords.build(input),
  outputSchema: strictObject({ alternatives: stringArray({ text: { type: "string" }, nuance: { type: "string" } }) }),
  finalize(output, input) {
    const { phrase } = input;
    if (!isObj(output) || !Array.isArray(output.alternatives)) return { ok: false, error: "expected alternatives" };
    const seen = /* @__PURE__ */ new Set([normalise(phrase)]);
    const alternatives = [];
    for (const a of output.alternatives) {
      if (!isObj(a) || typeof a.text !== "string") continue;
      const t = a.text.trim();
      if (!t || words(t) > 5 || t.length > 50 || seen.has(normalise(t))) continue;
      seen.add(normalise(t));
      alternatives.push({ text: t, nuance: typeof a.nuance === "string" ? a.nuance.trim().slice(0, 120) : "" });
      if (alternatives.length === 8) break;
    }
    if (!alternatives.length) return { ok: false, error: "no usable alternatives" };
    return { ok: true, data: { alternatives } };
  },
  maxOutputTokens: 2048
};
const getUnstuck = {
  validateInput(input) {
    if (!isObj(input)) return "input must be an object";
    const extra = onlyKeys(input, ["sectionTitle", "documentType", "sectionGuidance", "brief", "projectInstructions", "sectionText", "outline"]);
    if (extra) return `unexpected field "${extra}"`;
    const checks = [
      ["sectionTitle", str(input.sectionTitle, 160, { required: true })],
      ["documentType", str(input.documentType, 80)],
      ["sectionGuidance", str(input.sectionGuidance, 600)],
      ["brief", str(input.brief, 1500)],
      ["projectInstructions", str(input.projectInstructions, 2e3)],
      ["sectionText", str(input.sectionText, 6e3)]
    ];
    for (const [k, e] of checks) if (e) return `${k} ${e}`;
    if (input.outline !== void 0) {
      if (!Array.isArray(input.outline) || input.outline.length > 40 || input.outline.some((t) => typeof t !== "string" || t.length > 160)) {
        return "outline must be a list of up to 40 section titles";
      }
    }
    return null;
  },
  build: (input) => unstuck.build(input),
  outputSchema: strictObject({
    questions: { type: "array", items: { type: "string" } },
    angles: { type: "array", items: { type: "string" } },
    starters: { type: "array", items: { type: "string" } }
  }),
  finalize(output) {
    if (!isObj(output)) return { ok: false, error: "expected an object" };
    const list = (v, maxWords, maxItems, fix = (s) => s) => (Array.isArray(v) ? v : []).filter((s) => typeof s === "string" && s.trim().length > 0).map((s) => fix(s.trim())).filter((s) => words(s) <= maxWords).slice(0, maxItems);
    const questions = list(output.questions, 30, 5).filter((q) => q.endsWith("?"));
    const angles = list(output.angles, 25, 3);
    const starters = list(output.starters, 12, 3, (s) => s.replace(/[.…\s]+$/u, "") + "\u2026");
    if (!questions.length && !angles.length) return { ok: false, error: "no usable prompts" };
    return { ok: true, data: { questions, angles, starters } };
  },
  maxOutputTokens: 2048
};
const WORKFLOWS = {
  "connection-test": {
    validateInput: (input) => input === void 0 || isObj(input) && Object.keys(input).length === 0 ? null : "connection-test takes no input",
    build: () => ({ system: connectionTest.system, user: connectionTest.user }),
    outputSchema: strictObject({ status: { type: "string", enum: ["ok"] } }),
    finalize: (o) => isObj(o) && o.status === "ok" ? { ok: true, data: { status: "ok" } } : { ok: false, error: 'expected {"status":"ok"}' },
    // Generous on purpose: some models spend output tokens on internal reasoning first.
    maxOutputTokens: 512
  },
  "refine-selection": refineSelection,
  "find-words": findWordsWorkflow,
  "get-unstuck": getUnstuck
};
export {
  WORKFLOWS
};
