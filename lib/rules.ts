// Every safety rule lives here, as plain code. The model never decides whether
// a rule applies: the service layer calls these functions on every cart change,
// preview and order, whichever client (MCP or web chat) asked.

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"] as const;

export const HIGH_VALUE_LIMIT = 2000;

const ALIASES: Record<string, string[]> = {
  peanut: ["peanut", "peanuts", "groundnut", "groundnuts", "moongphali"],
  tree_nut: ["tree_nut", "tree nut", "tree nuts", "cashew", "cashews", "almond", "almonds", "walnut", "walnuts", "pistachio", "pistachios"],
  dairy: ["dairy", "milk", "lactose"],
  gluten: ["gluten", "wheat"],
  soy: ["soy", "soya"],
  egg: ["egg", "eggs"],
  shellfish: ["shellfish", "prawn", "prawns", "shrimp", "crab", "lobster"],
};

/** Turn what a person typed ("Peanuts", "nuts") into the dataset's allergen tags. */
export function normalizeAllergens(input: string[]): string[] {
  const out = new Set<string>();
  for (const raw of input) {
    const word = raw.trim().toLowerCase();
    if (!word) continue;
    if (word === "nut" || word === "nuts") {
      out.add("peanut").add("tree_nut");
      continue;
    }
    const tag = Object.keys(ALIASES).find((key) => ALIASES[key].includes(word));
    out.add(tag ?? word);
  }
  return [...out].sort();
}

export interface Restrictions {
  diet: Diet;
  allergens: string[];
}

/**
 * Restrictions a person states in chat ("no peanuts, I'm vegetarian"). These can
 * only ever make the rules stricter than the saved profile, never looser.
 */
export function restrictionsFromText(text: string): { allergens: string[]; diet?: Diet } {
  const lower = text.toLowerCase().replace(/’/g, "'");
  const words = [...Object.values(ALIASES).flat(), "nut", "nuts"].sort((a, b) => b.length - a.length);
  const word = `(?:${words.join("|")})\\b`;
  // "allergic to peanuts and soy": the trigger applies to the whole list after it.
  const trigger = "\\b(?:no|without|avoid|bina|allergic to|allergy to|allergies to|can't eat|cannot eat|don't eat)";
  const joiner = "\\s*(?:,\\s*(?:and\\s+|or\\s+)?|\\band\\b|\\bor\\b|&|/|\\baur\\b)\\s*(?:no\\s+|any\\s+)?";
  const listed = new RegExp(`${trigger}\\s+(?:any\\s+)?(${word}(?:${joiner}${word})*)`, "g");
  const after = new RegExp(`\\b(${word})(?:[\\s-]+(?:free|allergy)|\\s+(?:nahi|mat))\\b`, "g");

  const found: string[] = [];
  for (const [, list] of lower.matchAll(listed)) found.push(...(list.match(new RegExp(`\\b${word}`, "g")) ?? []));
  for (const [, one] of lower.matchAll(after)) found.push(one);

  // "non-vegetarian" and "not vegetarian" must not count as vegetarian.
  const positive = lower.replace(/\b(?:non|not(?:\s+a)?)[\s-]*(?:veg(?:etarian|an)?|jain)\b/g, " ");
  let diet: Diet | undefined;
  if (/\bjain\b/.test(positive)) diet = "jain";
  else if (/\b(?:i am|i'm|im|strictly|pure)\s+(?:a\s+)?(?:pure\s+)?veg\b|\bvegetarian\b|\bvegan\b/.test(positive)) diet = "veg";
  return { allergens: normalizeAllergens(found), diet };
}

const STRICTNESS: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };

export function stricter(a: Restrictions, b: { allergens?: string[]; diet?: Diet }): Restrictions {
  const diet = b.diet && STRICTNESS[b.diet] > STRICTNESS[a.diet] ? b.diet : a.diet;
  return { diet, allergens: [...new Set([...a.allergens, ...(b.allergens ?? [])])] };
}

export interface DishFacts {
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
}

/** Why this person must not be served this dish, or null if it is safe. */
export function blockReason(dish: DishFacts, who: Restrictions): string | null {
  const hit = dish.allergens.filter((a) => who.allergens.includes(a));
  if (hit.length) return `contains ${hit.join(", ")}`;
  if (who.diet === "veg" && dish.veg_type !== "veg") return "not vegetarian";
  if (who.diet === "eggetarian" && dish.veg_type === "nonveg") return "not eggetarian";
  if (who.diet === "jain" && !(dish.veg_type === "veg" && dish.jain_friendly)) return "not Jain-friendly";
  return null;
}

/** Delivery ETA in minutes: cooking time plus straight-line travel at about 20 km/h. */
export function etaMinutes(prepMinutes: number, from: { lat: number; lng: number }, to: { lat: number; lng: number }): number {
  return Math.ceil(prepMinutes + distanceKm(from, to) * 3);
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export const ORDER_FLOW = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type OrderStatus = (typeof ORDER_FLOW)[number] | "CANCELLED";

/**
 * The order-status simulator. Status is worked out from the time elapsed, so it
 * needs no background worker and behaves the same on serverless hosting.
 */
export function orderStatus(placedAt: Date, cancelledAt: Date | null, now: Date, stepSeconds: number): OrderStatus {
  if (cancelledAt) return "CANCELLED";
  const step = Math.floor((now.getTime() - placedAt.getTime()) / (stepSeconds * 1000));
  return ORDER_FLOW[Math.max(0, Math.min(step, ORDER_FLOW.length - 1))];
}

export const CANCELLABLE: OrderStatus[] = ["PLACED", "ACCEPTED"];

/** True when a chat message is a clear go-ahead (English or Hinglish). */
export function isAffirmative(text: string): boolean {
  // Politeness around the answer ("please place it", "place it please") is ignored.
  const t = text.trim().toLowerCase().replace(/[.!,]/g, "").replace(/^(?:(?:please|pls|plz)\s+)+/, "");
  if (/\b(no|not|don't|dont|wait|stop|cancel|nahi|mat|but)\b/.test(t)) return false;
  return /^(yes|yep|yeah|confirm|confirmed|ok|okay|sure|go ahead|place it|place the order|place my order|place this order|confirm the order|order it|do it|haan|ha|han|theek hai|kar do)\b/.test(t);
}

/** A spending limit stated in chat ("under 300"). "under 30 minutes" is not one. */
export function maxTotalFromText(text: string): number | undefined {
  const lower = text.toLowerCase().replace(/(\d),(?=\d{3})/g, "$1");
  const before = lower.match(
    /(?:under|below|within|less than|not more than|up ?to|max(?:imum)?|budget(?: of| is)?)\s*(?:₹|rs\.?\s*|inr\s*)?(\d{2,6})(?!\d)(?!\s*(?:min|mins|minutes|km))/,
  );
  // Hinglish puts the number first: "200 ke andar", "300 se kam".
  const after = lower.match(/(\d{2,6})\s*(?:₹|rs\.?|rupees?|rupaye)?\s*(?:ke andar|se kam|tak\b|or less)/);
  const match = before ?? after;
  return match ? Number(match[1]) : undefined;
}

export interface Turn {
  role: "user" | "assistant";
  text: string;
  /** Previews issued during this turn. */
  previews: { id: string; highValue: boolean }[];
  /** True if an order was placed during this turn. */
  ordered?: boolean;
}

/**
 * Has the user actually approved this preview? They must have replied with a
 * clear yes AFTER seeing it, and twice when the total is above the high-value
 * limit. A preview made during the current reply can never be approved.
 */
export function approvalError(turns: Turn[], confirmationId: string): string | null {
  const shownAt = turns.findIndex((t) => t.previews.some((p) => p.id === confirmationId));
  if (shownAt === -1) return "Show the user this preview and wait for them to say yes before placing the order.";
  const replies = turns.slice(shownAt + 1).filter((t) => t.role === "user");
  const last = replies.at(-1);
  if (!last || !isAffirmative(last.text)) return "The user has not said yes to this preview.";
  const highValue = turns[shownAt].previews.some((p) => p.id === confirmationId && p.highValue);
  if (highValue && replies.filter((t) => isAffirmative(t.text)).length < 2) {
    return `The total is above ₹${HIGH_VALUE_LIMIT}. Ask the user once more to confirm the amount, and wait.`;
  }
  return null;
}

/** May Genie empty a cart holding another restaurant's food? Only if the user agreed. */
export function mayReplaceCart(lastUserText: string): boolean {
  return isAffirmative(lastUserText) || /\b(replace|clear|empty|remove|start (?:over|fresh)|forget|instead|new order)\b/i.test(lastUserText);
}

export function isHinglish(text: string): boolean {
  return /[\u0900-\u097F]|\b(kuch|mangwa|mangao|chahiye|khana|khilao|karo|kardo|andar|meetha|teekha|nahi|hai|mujhe|bhai|jaldi|wala|wali|kya|bhook|haan)\b/i.test(text);
}
