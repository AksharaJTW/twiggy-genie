import { describe, expect, it } from "vitest";
import { approvalError, isAffirmative, maxTotalFromText, normalizeAllergens, orderStatus, restrictionsFromText, stricter } from "@/lib/rules";

describe("rules", () => {
  it("maps everyday words to allergen tags", () => {
    expect(normalizeAllergens(["Peanuts", "milk", "nuts"])).toEqual(["dairy", "peanut", "tree_nut"]);
  });

  it("picks up restrictions said in chat, including Hinglish-style requests", () => {
    expect(restrictionsFromText("no peanuts, I am vegetarian")).toEqual({ allergens: ["peanut"], diet: "veg" });
    expect(restrictionsFromText("I am allergic to soy").allergens).toEqual(["soy"]);
    expect(restrictionsFromText("a dairy-free dinner").allergens).toEqual(["dairy"]);
    expect(restrictionsFromText("egg fried rice please").allergens).toEqual([]);
  });

  it("only ever tightens the profile", () => {
    expect(stricter({ diet: "jain", allergens: ["soy"] }, { diet: "veg" })).toEqual({ diet: "jain", allergens: ["soy"] });
  });

  it("recognises a clear yes and nothing else", () => {
    for (const yes of ["yes", "Yes, place it", "go ahead", "haan", "Please please place the order.", "pls confirm"]) expect(isAffirmative(yes)).toBe(true);
    for (const no of ["no", "yes but make it two", "wait", "add one more", "nahi", "please don't place it", "please make it two"]) expect(isAffirmative(no)).toBe(false);
  });

  it("moves orders through the lifecycle with time", () => {
    const at = new Date(0);
    expect(orderStatus(at, null, new Date(0), 10)).toBe("PLACED");
    expect(orderStatus(at, null, new Date(25_000), 10)).toBe("PREPARING");
    expect(orderStatus(at, null, new Date(999_000), 10)).toBe("DELIVERED");
    expect(orderStatus(at, at, new Date(999_000), 10)).toBe("CANCELLED");
  });
});

describe("approval gate", () => {
  const ask = (text: string) => ({ role: "user" as const, text, previews: [] });
  const show = (highValue = false) => ({ role: "assistant" as const, text: "Place it?", previews: [{ id: "p1", highValue }] });

  it("needs a yes given after the preview was shown", () => {
    expect(approvalError([ask("yes order biryani")], "p1")).toMatch(/preview/);
    expect(approvalError([ask("biryani"), show()], "p1")).not.toBeNull();
    expect(approvalError([ask("biryani"), show(), ask("make it two")], "p1")).not.toBeNull();
    expect(approvalError([ask("biryani"), show(), ask("yes")], "p1")).toBeNull();
  });

  it("needs two yeses above the high-value limit", () => {
    const once = [ask("biryani for the office"), show(true), ask("yes")];
    expect(approvalError(once, "p1")).toMatch(/once more/);
    expect(approvalError([...once, ask("yes, confirm")], "p1")).toBeNull();
  });

  it("reads a price limit but not a time limit", () => {
    expect(maxTotalFromText("something spicy under ₹300 that arrives in under 30 minutes")).toBe(300);
    expect(maxTotalFromText("within 30 minutes")).toBeUndefined();
  });
});
