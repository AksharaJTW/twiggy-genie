// npm run eval                 all 40 sample intents
// npm run eval -- 5            the first 5 (quick check)
// EVAL_IDS=9,16 npm run eval   only those intents; EVALS.md is left alone
// Options: EVAL_DELAY_MS (pause between intents for free-tier rate limits),
// EVAL_PRICE_IN / EVAL_PRICE_OUT (USD per million tokens, to report cost).
import { writeFileSync } from "node:fs";
import intents from "../data/intents.json";
import { pickModel } from "../lib/agent";
import { runIntent, summarise, type Intent, type Outcome } from "../lib/evaluate";

try {
  process.loadEnvFile(".env.local");
} catch {
  // No file: the key may already be in the environment.
}

const only = process.env.EVAL_IDS?.split(",").map(Number);
const count = Number(process.argv[2]) || intents.length;
const delay = Number(process.env.EVAL_DELAY_MS ?? 4000);
const model = pickModel();
const outcomes: Outcome[] = [];
let errored = 0;

const chosen = only ? (intents as Intent[]).filter((i) => only.includes(i.id)) : (intents as Intent[]).slice(0, count);
for (const intent of chosen) {
  try {
    const outcome = await runIntent(intent, model);
    outcomes.push(outcome);
    console.log(`${outcome.success ? "pass" : "FAIL"} #${intent.id} ${intent.text} ${[...outcome.violations, ...outcome.failures].join("; ")}`);
  } catch (error) {
    errored += 1;
    console.log(`ERROR #${intent.id}: ${(error as Error).message}`);
  }
  await new Promise((resolve) => setTimeout(resolve, delay));
}

if (!outcomes.length) {
  console.error("Nothing ran. Check the API key and model name.");
  process.exit(1);
}
const price = process.env.EVAL_PRICE_IN
  ? { input: Number(process.env.EVAL_PRICE_IN), output: Number(process.env.EVAL_PRICE_OUT) }
  : undefined;
const report = `${summarise(outcomes, price)}\nIntents that could not run (API errors): ${errored}\n`;
if (!only) writeFileSync("EVALS.md", `# Eval results\n\nRun on ${new Date().toISOString()} with \`npm run eval\`.\n\n${report}`);
console.log(`\n${report}${only ? "" : "\nSaved to EVALS.md"}`);
process.exit(0);
