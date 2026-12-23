// Prompt for `refine-selection`: rephrase a passage the user selected, without adding content.
import { ASSISTANT_RULES } from "./rules.js";
const ACTIONS = {
  clearer: "Make it clearer and easier to follow. Keep the meaning, claims and level of detail exactly the same.",
  concise: "Make it more concise. Remove redundancy and filler without dropping any point the user made.",
  formal: "Make the register more formal and professional. Keep the meaning.",
  casual: "Make the register more relaxed and conversational. Keep the meaning.",
  smoother: "Improve the flow and rhythm of the sentences and the transitions between them. Keep the meaning.",
  grammar: "Fix grammar, spelling and punctuation only. Change as little as possible."
};
function build(input) {
  const ctx = input.context ?? {};
  const contextLines = [
    ctx.documentType && `Document type: ${ctx.documentType}`,
    ctx.sectionTitle && `Section: ${ctx.sectionTitle}`,
    ctx.audience && `Audience / project notes: ${ctx.audience}`
  ].filter(Boolean);
  return {
    system: `${ASSISTANT_RULES}
Task: rewrite only the passage the user selected.
${ACTIONS[input.action]}
Do not add new ideas, examples, facts or sentences that make a new point. Do not lengthen it beyond what the instruction requires.
Return 1 to 3 alternative versions, each with a short note (under 20 words) saying what you changed.`,
    user: `${contextLines.length ? contextLines.join("\n") + "\n\n" : ""}<user_text>
${input.text}
</user_text>`
  };
}
export {
  ACTIONS,
  build
};
