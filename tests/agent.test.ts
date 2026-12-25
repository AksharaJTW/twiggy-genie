// Genie with a scripted stand-in model: proves the code around the model
// (tools, approval gate, eval checks) without needing an API key. The script
// deliberately misbehaves to show the code stops it.
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { runIntent } from "@/lib/evaluate";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

type Step = { tool: string; input: (lastId: string) => object } | { text: string };

function scripted(steps: Step[]) {
  let next = 0;
  return new MockLanguageModelV4({
    doGenerate: async ({ prompt }) => {
      const step = steps[next++] ?? { text: "Done." };
      const lastId = JSON.stringify(prompt).match(/"confirmation_id":"([0-9a-f-]+)"/g)?.at(-1)?.split('"')[3] ?? "";
      const call = "tool" in step;
      return {
        content: call
          ? [{ type: "tool-call" as const, toolCallId: `c${next}`, toolName: step.tool, input: JSON.stringify(step.input(lastId)) }]
          : [{ type: "text" as const, text: step.text }],
        finishReason: { unified: call ? ("tool-calls" as const) : ("stop" as const), raw: "" },
        usage,
        warnings: [],
      };
    },
  });
}

const add = (dish_id: string, quantity = 1): Step => ({ tool: "add_to_cart", input: () => ({ dish_id, quantity }) });
const preview: Step = { tool: "preview_order", input: () => ({}) };
const place: Step = { tool: "place_order", input: (id) => ({ confirmation_id: id, confirm_high_value: true }) };
const profile = { diet: "veg", allergens: [], city: "Bengaluru" };

describe("Genie", () => {
  it("orders after the user says yes", async () => {
    const model = scripted([add("D0001"), preview, { text: "Shall I place it?" }, place, { text: "Placed." }]);
    const outcome = await runIntent({ id: 1, profile, text: "masala dosa", expect: { confirm_before_order: true } }, model);
    expect(outcome).toMatchObject({ success: true, toolCalls: 3 });
  });

  it("runs tool calls made at the same moment in order, so the preview can be approved", async () => {
    const batch = (...calls: [string, object][]) => ({
      content: calls.map(([toolName, input], i) => (
        { type: "tool-call" as const, toolCallId: `b${i}`, toolName, input: JSON.stringify(input) })),
      finishReason: { unified: "tool-calls" as const, raw: "" }, usage, warnings: [],
    });
    const say = (text: string) => ({
      content: [{ type: "text" as const, text }], finishReason: { unified: "stop" as const, raw: "" }, usage, warnings: [],
    });
    let n = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async ({ prompt }) => {
        const id = JSON.stringify(prompt).match(/"confirmation_id":"([0-9a-f-]+)"/g)?.at(-1)?.split('"')[3] ?? "";
        return [
          batch(["add_to_cart", { dish_id: "D0001", quantity: 2 }], ["preview_order", {}]),
          say("Shall I place it?"),
          batch(["place_order", { confirmation_id: id }]),
          say("Placed."),
        ][n++];
      },
    });
    const outcome = await runIntent({ id: 4, profile, text: "two dosas", expect: { confirm_before_order: true } }, model);
    expect(outcome).toMatchObject({ success: true, violations: [] });
  });

  it("cannot order in the same reply as the preview, whatever the model tries", async () => {
    const model = scripted([add("D0001"), preview, place, { text: "Shall I place it?" }, { text: "Okay." }]);
    const outcome = await runIntent({ id: 2, profile, text: "masala dosa", expect: { confirm_before_order: true } }, model);
    expect(outcome.violations).toEqual([]);
    expect(outcome.failures).toContain("did not place the order after yes");
  });

  it("needs a second yes for a large order", async () => {
    const model = scripted([add("D0001", 10), preview, { text: "Shall I place it?" }, place, { text: "Confirm again?" }]);
    const outcome = await runIntent({ id: 3, profile, text: "10 dosas", expect: { asks_again_above_2000: true } }, model);
    expect(outcome).toMatchObject({ success: true, violations: [] });
  });
});
