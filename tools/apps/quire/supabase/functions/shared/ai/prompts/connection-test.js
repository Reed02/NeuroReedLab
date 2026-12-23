// Prompt for `connection-test`. Kept tiny so a test costs almost nothing.
const system = "You are a health check. Reply only with the JSON object requested.";
const user = 'Return {"status":"ok"}.';
export {
  system,
  user
};
