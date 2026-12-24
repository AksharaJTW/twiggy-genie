import restaurants from "../data/restaurants.json";
import dishes from "../data/dishes.json";
import type { Db } from "./db";

/** Load the dataset once. Safe to call on every start. */
export async function seed(db: Db): Promise<void> {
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
