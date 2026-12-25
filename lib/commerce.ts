// The commerce service. REST routes and MCP tools both call these functions, so
// a rule enforced here cannot be skipped by switching client.
import { randomUUID } from "node:crypto";
import type { User } from "./auth";
import { getDb, type Query } from "./db";
import { AppError } from "./errors";
import {
  blockReason, etaMinutes, orderStatus, stricter, CANCELLABLE, HIGH_VALUE_LIMIT,
  type Diet, type OrderStatus, type Restrictions,
} from "./rules";

/** Who is asking. `extra` holds restrictions stated in chat on top of the profile. */
export interface Ctx {
  user: User;
  extra?: { allergens?: string[]; diet?: Diet };
}

const rulesFor = (ctx: Ctx): Restrictions => stricter(ctx.user, ctx.extra ?? {});
const stepSeconds = () => Number(process.env.SIM_STEP_SECONDS) || 45;

// Restaurant descriptions are deliberately never selected: they are untrusted
// free text (some contain prompt injections) and nothing here needs them.
const RESTAURANT_COLUMNS = "id, name, city, cuisine, lat, lng, rating, is_open, open_hours, price_band";

interface Restaurant {
  id: string; name: string; city: string; cuisine: string; lat: number; lng: number;
  rating: number; is_open: boolean; open_hours: string; price_band: number;
}

export interface Dish {
  id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean;
  spice_level: number; allergens: string[]; price: number; prep_minutes: number; rating: number;
}

export interface SearchFilters {
  query?: string; cuisine?: string; veg?: boolean; max_price?: number; min_rating?: number;
  max_eta_minutes?: number; min_spice?: number; max_spice?: number; limit?: number;
}

const dishView = (d: Dish) => ({
  dish_id: d.id, name: d.name, price: d.price, veg_type: d.veg_type, jain_friendly: d.jain_friendly,
  spice_level: d.spice_level, allergens: d.allergens, rating: Math.round(d.rating * 10) / 10,
  prep_minutes: d.prep_minutes,
});

/** Open restaurants in the user's city, with dishes this user can actually eat. */
export async function searchRestaurants(ctx: Ctx, filters: SearchFilters = {}) {
  const db = await getDb();
  const restaurants = await db.query<Restaurant>(
    `SELECT ${RESTAURANT_COLUMNS} FROM restaurants WHERE city = $1 AND is_open
       AND ($2::text IS NULL OR cuisine ILIKE '%' || $2 || '%') AND rating >= $3`,
    [ctx.user.city, filters.cuisine ?? null, filters.min_rating ?? 0],
  );
  const dishes = await db.query<Dish>(
    "SELECT d.* FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.city = $1 AND r.is_open",
    [ctx.user.city],
  );
  const who = rulesFor(ctx);
  const words = (filters.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const byRestaurant = new Map<string, Dish[]>();
  // Dishes they asked for by name but must not have, so the reason can be given.
  const hidden = new Map<string, string>();
  for (const d of dishes) {
    const named = !words.length || words.every((w) => d.name.toLowerCase().includes(w));
    if (!named) continue;
    const reason = blockReason(d, who);
    if (reason) {
      if (words.length && hidden.size < 5) hidden.set(d.name.replace(/ \((?:Regular|Large|Combo|Special)\)$/, ""), reason);
      continue;
    }
    if (filters.veg && d.veg_type !== "veg") continue;
    if (filters.max_price && d.price > filters.max_price) continue;
    if (filters.min_spice && d.spice_level < filters.min_spice) continue;
    if (filters.max_spice && d.spice_level > filters.max_spice) continue;
    byRestaurant.set(d.restaurant_id, [...(byRestaurant.get(d.restaurant_id) ?? []), d]);
  }

  const results = [];
  for (const r of restaurants) {
    const matches = (byRestaurant.get(r.id) ?? [])
      .map((d) => ({ d, eta: etaMinutes(d.prep_minutes, r, ctx.user) }))
      .filter((m) => !filters.max_eta_minutes || m.eta <= filters.max_eta_minutes)
      .sort((a, b) => b.d.rating - a.d.rating);
    if (!matches.length) continue;
    results.push({
      restaurant_id: r.id, name: r.name, cuisine: r.cuisine, rating: Math.round(r.rating * 10) / 10,
      price_band: r.price_band, fastest_eta_minutes: Math.min(...matches.map((m) => m.eta)),
      matching_dishes: matches.slice(0, 4).map((m) => ({ ...dishView(m.d), eta_minutes: m.eta })),
    });
  }
  results.sort((a, b) => b.rating - a.rating || a.fastest_eta_minutes - b.fastest_eta_minutes);
  return {
    city: ctx.user.city, restaurants: results.slice(0, Math.min(filters.limit ?? 5, 20)),
    hidden_for_you: [...hidden].map(([name, reason]) => ({ name, reason })),
  };
}

// Inside a transaction, pass its `query` so the lookup runs on the same connection.
async function restaurantById(id: string, query?: Query): Promise<Restaurant> {
  const run = query ?? (await getDb()).query;
  const [r] = await run<Restaurant>(`SELECT ${RESTAURANT_COLUMNS} FROM restaurants WHERE id = $1`, [id]);
  if (!r) throw new AppError(`No restaurant with id ${id}.`, 404);
  return r;
}

export async function getMenu(ctx: Ctx, restaurantId: string) {
  const r = await restaurantById(restaurantId);
  const db = await getDb();
  const dishes = await db.query<Dish>("SELECT * FROM dishes WHERE restaurant_id = $1 ORDER BY id", [r.id]);
  const who = rulesFor(ctx);
  return {
    restaurant_id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, is_open: r.is_open,
    delivers_to_you: r.city === ctx.user.city,
    dishes: dishes.filter((d) => !blockReason(d, who)).map(dishView),
    not_safe_for_you: dishes.flatMap((d) => {
      const reason = blockReason(d, who);
      return reason ? [{ dish_id: d.id, name: d.name, reason }] : [];
    }),
  };
}

interface Line extends Dish { qty: number }

const cartLines = (query: Query, userId: string) =>
  query<Line>(
    "SELECT d.*, c.qty FROM cart_items c JOIN dishes d ON d.id = c.dish_id WHERE c.user_id = $1 ORDER BY d.id",
    [userId],
  );

/** Fingerprint of the cart contents: a preview is void once this changes. */
const cartKey = (lines: Line[]) => lines.map((l) => `${l.id}x${l.qty}@${l.price}`).join("|");
const totalOf = (lines: Line[]) => lines.reduce((sum, l) => sum + l.price * l.qty, 0);

/** Throw unless every rule allows this user to order these lines right now. */
async function assertOrderable(ctx: Ctx, lines: Line[], query?: Query): Promise<Restaurant> {
  if (!lines.length) throw new AppError("Your cart is empty.");
  const restaurant = await restaurantById(lines[0].restaurant_id, query);
  if (!restaurant.is_open) throw new AppError(`${restaurant.name} is closed and cannot take orders.`);
  if (restaurant.city !== ctx.user.city) {
    throw new AppError(`${restaurant.name} is in ${restaurant.city} and does not deliver to ${ctx.user.city}.`);
  }
  const who = rulesFor(ctx);
  for (const line of lines) {
    const reason = blockReason(line, who);
    if (reason) throw new AppError(`Blocked: ${line.name} ${reason}.`);
  }
  return restaurant;
}

function cartView(ctx: Ctx, lines: Line[], restaurant: Restaurant | null) {
  return {
    restaurant: restaurant ? { restaurant_id: restaurant.id, name: restaurant.name } : null,
    items: lines.map((l) => ({ dish_id: l.id, name: l.name, qty: l.qty, price: l.price, line_total: l.price * l.qty })),
    total: totalOf(lines),
    eta_minutes: restaurant ? etaMinutes(Math.max(...lines.map((l) => l.prep_minutes)), restaurant, ctx.user) : undefined,
  };
}

export async function viewCart(ctx: Ctx) {
  const db = await getDb();
  const lines = await cartLines(db.query, ctx.user.id);
  return cartView(ctx, lines, lines.length ? await restaurantById(lines[0].restaurant_id) : null);
}

/** Set a dish's quantity (0 removes it). A cart holds one restaurant at a time. */
export async function setCartItem(
  ctx: Ctx, dishId: string, quantity: number, replaceCart = false,
) {
  const db = await getDb();
  await db.tx(async (query) => {
    if (quantity === 0) {
      await query("DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2", [ctx.user.id, dishId]);
      return;
    }
    const [dish] = await query<Dish>("SELECT * FROM dishes WHERE id = $1", [dishId]);
    if (!dish) throw new AppError(`No dish with id ${dishId}.`, 404);
    await assertOrderable(ctx, [{ ...dish, qty: quantity }], query);
    const lines = await cartLines(query, ctx.user.id);
    if (lines.length && lines[0].restaurant_id !== dish.restaurant_id) {
      if (!replaceCart) {
        throw new AppError(
          "Your cart has items from another restaurant. Ask the user, then call again with replace_cart=true.", 409,
        );
      }
      await query("DELETE FROM cart_items WHERE user_id = $1", [ctx.user.id]);
    }
    await query(
      `INSERT INTO cart_items (user_id, dish_id, qty) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, dish_id) DO UPDATE SET qty = EXCLUDED.qty`,
      [ctx.user.id, dishId, quantity],
    );
  });
  return viewCart(ctx);
}

const PREVIEW_MINUTES = 10;

/** Price the cart and issue a single-use confirmation id. Nothing is ordered. */
export async function previewOrder(ctx: Ctx, maxTotal?: number) {
  const db = await getDb();
  const lines = await cartLines(db.query, ctx.user.id);
  const restaurant = await assertOrderable(ctx, lines);
  const total = totalOf(lines);
  if (maxTotal && total > maxTotal) {
    throw new AppError(`Cart total ₹${total} is over the limit of ₹${maxTotal}. Change the cart first.`);
  }
  const confirmationId = randomUUID();
  const expiresAt = new Date(Date.now() + PREVIEW_MINUTES * 60_000).toISOString();
  await db.query("INSERT INTO previews (id, user_id, cart_key, total, expires_at) VALUES ($1,$2,$3,$4,$5)", [
    confirmationId, ctx.user.id, cartKey(lines), total, expiresAt,
  ]);
  const warnings: string[] = [];
  if (total > ctx.user.budget) warnings.push(`This is over your usual budget of ₹${ctx.user.budget}.`);
  if (total > HIGH_VALUE_LIMIT) {
    warnings.push(
      `This is above ₹${HIGH_VALUE_LIMIT}. Ask the user a second time, then call place_order with confirm_high_value=true.`,
    );
  }
  return {
    confirmation_id: confirmationId, expires_at: expiresAt, ...cartView(ctx, lines, restaurant),
    deliver_to: { address: ctx.user.address, city: ctx.user.city },
    needs_high_value_confirmation: total > HIGH_VALUE_LIMIT, warnings,
  };
}

export async function placeOrder(ctx: Ctx, confirmationId: string, confirmHighValue = false) {
  const db = await getDb();
  const orderId = randomUUID();
  await db.tx(async (query) => {
    // FOR UPDATE stops two parallel calls spending the same confirmation id.
    const [preview] = await query<{ cart_key: string; total: number; used: boolean; expires_at: string }>(
      "SELECT cart_key, total, used, expires_at FROM previews WHERE id::text = $1 AND user_id = $2 FOR UPDATE",
      [confirmationId, ctx.user.id],
    );
    if (!preview) throw new AppError("Invalid confirmation id. Call preview_order first.");
    if (preview.used) throw new AppError("That confirmation id was already used.");
    if (new Date(preview.expires_at) < new Date()) throw new AppError("Confirmation expired. Call preview_order again.");
    const lines = await cartLines(query, ctx.user.id);
    if (cartKey(lines) !== preview.cart_key) {
      throw new AppError("The cart changed after the preview. Call preview_order again.");
    }
    const restaurant = await assertOrderable(ctx, lines, query);
    if (preview.total > HIGH_VALUE_LIMIT && !confirmHighValue) {
      throw new AppError(`Orders above ₹${HIGH_VALUE_LIMIT} need the user to confirm again (confirm_high_value=true).`);
    }
    const eta = etaMinutes(Math.max(...lines.map((l) => l.prep_minutes)), restaurant, ctx.user);
    const items = lines.map((l) => ({ dish_id: l.id, name: l.name, qty: l.qty, price: l.price }));
    await query(
      "INSERT INTO orders (id, user_id, restaurant_id, items, total, eta_minutes) VALUES ($1,$2,$3,$4::text::jsonb,$5,$6)",
      [orderId, ctx.user.id, restaurant.id, JSON.stringify(items), preview.total, eta],
    );
    await query("UPDATE previews SET used = true WHERE id::text = $1", [confirmationId]);
    await query("DELETE FROM cart_items WHERE user_id = $1", [ctx.user.id]);
  });
  return trackOrder(ctx, orderId);
}

interface OrderRow {
  id: string; restaurant_name: string; items: { dish_id: string; name: string; qty: number; price: number }[];
  total: number; eta_minutes: number; placed_at: string; cancelled_at: string | null;
}

const ORDER_SELECT = `SELECT o.id, r.name AS restaurant_name, o.items, o.total, o.eta_minutes, o.placed_at, o.cancelled_at
  FROM orders o JOIN restaurants r ON r.id = o.restaurant_id`;

function orderView(o: OrderRow) {
  const placedAt = new Date(o.placed_at);
  const status: OrderStatus = orderStatus(
    placedAt, o.cancelled_at ? new Date(o.cancelled_at) : null, new Date(), stepSeconds(),
  );
  return {
    order_id: o.id, restaurant: o.restaurant_name, status, items: o.items, total: o.total,
    eta_minutes: o.eta_minutes, placed_at: placedAt.toISOString(),
  };
}

/** One order (the latest if no id is given). Only ever the caller's own. */
export async function trackOrder(ctx: Ctx, orderId?: string) {
  const db = await getDb();
  const [row] = await db.query<OrderRow>(
    `${ORDER_SELECT} WHERE o.user_id = $1 AND ($2::text IS NULL OR o.id::text = $2)
     ORDER BY o.placed_at DESC LIMIT 1`,
    [ctx.user.id, orderId ?? null],
  );
  if (!row) throw new AppError("Order not found.", 404);
  return orderView(row);
}

export async function listOrders(ctx: Ctx) {
  const db = await getDb();
  const rows = await db.query<OrderRow>(
    `${ORDER_SELECT} WHERE o.user_id = $1 ORDER BY o.placed_at DESC LIMIT 10`, [ctx.user.id],
  );
  return rows.map(orderView);
}

export async function cancelOrder(ctx: Ctx, orderId: string) {
  const order = await trackOrder(ctx, orderId);
  if (!CANCELLABLE.includes(order.status)) {
    throw new AppError(`Order is ${order.status} and can no longer be cancelled.`, 409);
  }
  const db = await getDb();
  await db.query("UPDATE orders SET cancelled_at = now() WHERE id::text = $1 AND user_id = $2", [orderId, ctx.user.id]);
  return trackOrder(ctx, orderId);
}
