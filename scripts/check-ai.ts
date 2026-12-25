import { advance, start } from "../server/src/game.js";
import { comment, moderate, recap, ask } from "../server/src/ai.js";
const b = advance(start("demo", 5), 6);
const line = await comment(b),
  friendly = await moderate("Great shot today!"),
  summary = await recap(b.state);
const answer = await ask(b.state, "What is the current score?"),
  blocked = await moderate("You idiot");
console.log({ line, friendly, summary, answer, blocked });
if (
  !line ||
  !friendly ||
  !summary.ai ||
  blocked !== false ||
  !answer.includes("6/0")
)
  process.exitCode = 1;
