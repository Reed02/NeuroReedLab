// Prompt for `find-words`: alternatives for a word or short phrase.
import { ASSISTANT_RULES } from "./rules.js";
function build(input) {
  return {
    system: `${ASSISTANT_RULES}
Task: suggest 3 to 8 alternative words or short phrases (at most 5 words each) that could replace the selected phrase in its sentence.
For each, give a short note (under 15 words) on how its meaning or tone differs.
Only suggest replacements that fit grammatically in the sentence.`,
    user: `Phrase to replace:
<user_text>
${input.phrase}
</user_text>${input.sentence ? `

Sentence it appears in:
<user_text>
${input.sentence}
</user_text>` : ""}`
  };
}
export {
  build
};
