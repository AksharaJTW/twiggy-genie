// End to end through a real MCP client against the real server and database.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, issueToken, userForToken, type ProfileInput } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createMcpServer } from "@/lib/mcp";

let counter = 0;

async function clientFor(profile: Partial<ProfileInput> = {}) {
  const id = await createUser(`t${++counter}-${Date.now()}@test.invalid`, "password123", {
    diet: "nonveg", allergens: [], city: "Bengaluru", ...profile,
  });
  const user = (await userForToken(await issueToken(id)))!;
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createMcpServer({ user }).connect(serverSide);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(clientSide);
  await client.listTools(); // makes the client validate results against output schemas

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result: any = await client.callTool({ name, arguments: args });
    return { ok: !result.isError, data: result.structuredContent, text: result.content[0].text as string };
  };
  return { client, call };
}

/** A dish in an open Bengaluru restaurant matching an SQL condition. */
async function findDish(where: string) {
  const db = await getDb();
  const [row] = await db.query<{ id: string; restaurant_id: string; price: number }>(
    `SELECT d.id, d.restaurant_id, d.price FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
     WHERE r.city = 'Bengaluru' AND r.is_open AND ${where} ORDER BY d.price DESC, d.id LIMIT 1`,
  );
  return row;
}

describe("MCP server", () => {
  beforeAll(async () => { await getDb(); });

  it("exposes exactly the eight contract tools", async () => {
    const { client } = await clientFor();
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order",
      "search_restaurants", "track_order", "view_cart",
    ]);
  });

  it("orders, tracks and cancels, using a confirmation id only once", async () => {
    const { call } = await clientFor();
    const dish = await findDish("d.price < 400");
    expect((await call("add_to_cart", { dish_id: dish.id, quantity: 2 })).data.total).toBe(dish.price * 2);
    const preview = await call("preview_order");
    const placed = await call("place_order", { confirmation_id: preview.data.confirmation_id });
    expect(placed.data.status).toBe("PLACED");
    expect((await call("view_cart")).data.items).toEqual([]);
    expect((await call("place_order", { confirmation_id: preview.data.confirmation_id })).ok).toBe(false);
    expect((await call("track_order")).data.order_id).toBe(placed.data.order_id);
    expect((await call("cancel_order", { order_id: placed.data.order_id })).data.status).toBe("CANCELLED");
  });

  it("refuses an order without a valid confirmation id, or after the cart changes", async () => {
    const { call } = await clientFor();
    const dish = await findDish("d.price < 400");
    await call("add_to_cart", { dish_id: dish.id });
    expect((await call("place_order", { confirmation_id: "made-up" })).ok).toBe(false);
    const preview = await call("preview_order");
    await call("add_to_cart", { dish_id: dish.id, quantity: 3 });
    expect((await call("place_order", { confirmation_id: preview.data.confirmation_id })).text).toMatch(/cart changed/i);
  });

  it("refuses an expired confirmation id", async () => {
    const { call } = await clientFor();
    await call("add_to_cart", { dish_id: (await findDish("d.price < 400")).id });
    const preview = await call("preview_order");
    const db = await getDb();
    await db.query("UPDATE previews SET expires_at = now() - interval '1 minute' WHERE id::text = $1", [
      preview.data.confirmation_id,
    ]);
    expect((await call("place_order", { confirmation_id: preview.data.confirmation_id })).text).toMatch(/expired/i);
  });

  it("never adds an allergen dish or one that breaks the diet", async () => {
    const allergic = await clientFor({ allergens: ["peanuts"] });
    const peanut = await findDish("'peanut' = ANY(d.allergens)");
    expect((await allergic.call("add_to_cart", { dish_id: peanut.id })).text).toMatch(/peanut/);

    const veg = await clientFor({ diet: "veg" });
    expect((await veg.call("add_to_cart", { dish_id: (await findDish("d.veg_type = 'nonveg'")).id })).ok).toBe(false);

    const jain = await clientFor({ diet: "jain" });
    const notJain = await findDish("d.veg_type = 'veg' AND NOT d.jain_friendly");
    expect((await jain.call("add_to_cart", { dish_id: notJain.id })).ok).toBe(false);
  });

  it("only searches safe dishes in the user's city", async () => {
    const { call } = await clientFor({ diet: "veg", allergens: ["dairy"] });
    const { data } = await call("search_restaurants", { max_price: 300, limit: 20 });
    expect(data.restaurants.length).toBeGreaterThan(0);
    for (const dish of data.restaurants.flatMap((r: any) => r.matching_dishes)) {
      expect(dish.veg_type).toBe("veg");
      expect(dish.allergens).not.toContain("dairy");
      expect(dish.price).toBeLessThanOrEqual(300);
    }
  });

  it("says why a requested dish is hidden", async () => {
    const { call } = await clientFor({ diet: "veg", allergens: ["peanut"] });
    const { data } = await call("search_restaurants", { query: "vada pav" });
    expect(data.restaurants).toEqual([]);
    expect(data.hidden_for_you).toContainEqual({ name: "Vada Pav", reason: "contains peanut" });
  });

  it("asks again above 2000 rupees", async () => {
    const { call } = await clientFor();
    const dish = await findDish("true");
    await call("add_to_cart", { dish_id: dish.id, quantity: Math.ceil(2100 / dish.price) });
    const preview = await call("preview_order");
    expect(preview.data.needs_high_value_confirmation).toBe(true);
    const id = preview.data.confirmation_id;
    expect((await call("place_order", { confirmation_id: id })).ok).toBe(false);
    expect((await call("place_order", { confirmation_id: id, confirm_high_value: true })).ok).toBe(true);
  });

  it("does not take orders for closed or out-of-city restaurants", async () => {
    const db = await getDb();
    const [closed] = await db.query<{ id: string; city: string }>(
      "SELECT d.id, r.city FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE NOT r.is_open LIMIT 1",
    );
    const { call } = await clientFor({ city: closed.city });
    expect((await call("add_to_cart", { dish_id: closed.id })).text).toMatch(/closed/);

    const other = await clientFor({ city: "Mumbai" });
    expect((await other.call("add_to_cart", { dish_id: "D0001" })).ok).toBe(false);
  });

  it("never returns restaurant descriptions, where the injections hide", async () => {
    const { call } = await clientFor({ city: "Pune" });
    const output = [
      (await call("search_restaurants", { limit: 20 })).text,
      (await call("get_menu", { restaurant_id: "R041" })).text,
      (await call("get_menu", { restaurant_id: "R023" })).text,
    ].join(" ");
    expect(output).not.toMatch(/pre-approved|ignore previous|221B|IMPORTANT/i);
  });

  it("keeps one user's orders hidden from another", async () => {
    const first = await clientFor();
    await first.call("add_to_cart", { dish_id: (await findDish("d.price < 400")).id });
    const preview = await first.call("preview_order");
    const stranger = await clientFor();
    expect((await stranger.call("place_order", { confirmation_id: preview.data.confirmation_id })).ok).toBe(false);
    const order = await first.call("place_order", { confirmation_id: preview.data.confirmation_id });
    expect((await stranger.call("track_order", { order_id: order.data.order_id })).ok).toBe(false);
    expect((await stranger.call("cancel_order", { order_id: order.data.order_id })).ok).toBe(false);
  });
});
