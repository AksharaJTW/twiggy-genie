import bcrypt from "bcryptjs";
import restaurants from "../data/restaurants.json";
import dishes from "../data/dishes.json";
import type { Db } from "./db";

/** Load the dataset once. Safe to call on every start. */
export async function seed(db: Db): Promise<void> {
  await seedDemoUser(db);
  const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM dishes");
  if (n >= dishes.length) return;
  await db.query(
    `INSERT INTO restaurants SELECT * FROM jsonb_populate_recordset(null::restaurants, $1::text::jsonb)
     ON CONFLICT (id) DO NOTHING`,
    [JSON.stringify(restaurants)],
  );
  await db.query(
    `INSERT INTO dishes SELECT * FROM jsonb_populate_recordset(null::dishes, $1::text::jsonb)
     ON CONFLICT (id) DO NOTHING`,
    [JSON.stringify(dishes)],
  );
}

/** A public demo login for reviewers (listed in the README). Holds no real data. */
async function seedDemoUser(db: Db): Promise<void> {
  const email = "demo@twiggy.test";
  if ((await db.query("SELECT 1 FROM users WHERE email = $1", [email])).length) return;
  await db.query(
    `INSERT INTO users (id, email, password_hash, diet, allergens, city, address, lat, lng, budget)
     VALUES (gen_random_uuid(), $1, $2, 'veg', '{peanut}', 'Bengaluru', '12 Demo Street, Indiranagar',
             12.9719, 77.6412, 500)
     ON CONFLICT (email) DO NOTHING`,
    [email, await bcrypt.hash("twiggy-demo-123", 10)],
  );
}
