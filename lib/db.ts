// One small database interface with two backends:
//   DATABASE_URL set   -> real Postgres (Neon, Supabase)
//   DATABASE_URL unset -> embedded Postgres (PGlite), for local work and tests
import { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";
import { SCHEMA } from "./schema";
import { seed } from "./seed";

export type Query = <T = Record<string, any>>(sql: string, params?: unknown[]) => Promise<T[]>;

export interface Db {
  query: Query;
  /** Run several statements atomically. */
  tx<T>(fn: (query: Query) => Promise<T>): Promise<T>;
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  let db: Db;
  if (url) {
    const sql = postgres(url, { prepare: false, max: 3 });
    await sql.unsafe(SCHEMA);
    db = {
      query: async (text, params = []) => (await sql.unsafe(text, params as any[])) as any,
      tx: (fn) =>
        sql.begin((t) => fn(async (text, params = []) => (await t.unsafe(text, params as any[])) as any)) as any,
    };
  } else {
    const lite = new PGlite(process.env.PGLITE_DIR || undefined);
    await lite.exec(SCHEMA);
    db = {
      query: async (text, params = []) => (await lite.query(text, params as any[])).rows as any,
      tx: (fn) =>
        lite.transaction((t) =>
          fn(async (text, params = []) => (await t.query(text, params as any[])).rows as any),
        ) as any,
    };
  }
  await seed(db);
  return db;
}

// Cached on globalThis so dev reloads and warm serverless calls share one connection.
const globals = globalThis as unknown as { twiggyDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  globals.twiggyDb ??= connect().catch((error) => {
    globals.twiggyDb = undefined;
    throw error;
  });
  return globals.twiggyDb;
}
