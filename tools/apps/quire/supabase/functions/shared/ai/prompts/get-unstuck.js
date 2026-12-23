// Prompt for `get-unstuck`: help the user think when blocked on a section, without writing it.
import { ASSISTANT_RULES } from "./rules.js";
function build(input) {
  const parts = [
    input.documentType && `Document type: ${input.documentType}`,
    `Section the user is stuck on: ${input.sectionTitle}`,
    input.sectionGuidance && `What this section is for: ${input.sectionGuidance}`,
    input.outline?.length && `Document outline: ${input.outline.join(" / ")}`,
    input.brief && `The user's own description of the document:
<user_text>
${input.brief}
</user_text>`,
    input.projectInstructions && `Project notes:
<user_text>
${input.projectInstructions}
</user_text>`,
    input.sectionText ? `What the user has written in this section so far:
<user_text>
${input.sectionText}
</user_text>` : "The user has not written anything in this section yet."
  ].filter(Boolean);
  return {
    system: `${ASSISTANT_RULES}
Task: the user has writer's block on one section. Help them think. Do not write the section.
Return:
- questions: 3 to 5 specific questions (each under 25 words) that would help the user work out what they want to say here. Base them on what they have written and described.
- angles: up to 3 possible directions or approaches for the section, each a short phrase under 20 words. Name the direction; don't argue it.
- starters: up to 3 sentence openers the user could finish themselves, each under 10 words and ending with "\u2026". They must not contain facts or claims about the user.`,
    user: parts.join("\n\n")
  };
}
export {
  build
};
