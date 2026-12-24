import { createHash, randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { getDb } from "./db";
import { DIETS, normalizeAllergens, type Diet } from "./rules";
import { AppError } from "./errors";

export interface User {
  id: string;
  email: string;
  diet: Diet;
  allergens: string[];
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number;
}

const USER_COLUMNS = "u.id, u.email, u.diet, u.allergens, u.city, u.address, u.lat, u.lng, u.budget";

export const profileSchema = z.object({
  diet: z.enum(DIETS),
  allergens: z.array(z.string().max(40)).max(20).default([]),
  city: z.string().min(2).max(60),
  address: z.string().max(200).default(""),
  budget: z.number().int().positive().max(100000).default(500),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export type ProfileInput = z.input<typeof profileSchema>;

/** Resolve the city to its dataset spelling and pick a default delivery point. */
async function place(profile: z.output<typeof profileSchema>) {
  const db = await getDb();
  const [row] = await db.query<{ city: string; lat: number; lng: number }>(
    "SELECT city, avg(lat) AS lat, avg(lng) AS lng FROM restaurants WHERE lower(city) = lower($1) GROUP BY city",
    [profile.city.trim()],
  );
  if (!row) throw new AppError("We deliver in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune only.");
  return { city: row.city, lat: profile.lat ?? Number(row.lat), lng: profile.lng ?? Number(row.lng) };
}

export async function createUser(email: string, password: string, input: ProfileInput): Promise<string> {
  const profile = profileSchema.parse(input);
  const at = await place(profile);
  const id = randomUUID();
  const db = await getDb();
  const rows = await db.query(
    `INSERT INTO users (id, email, password_hash, diet, allergens, city, address, lat, lng, budget)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (email) DO NOTHING RETURNING id`,
    [id, email.trim().toLowerCase(), await bcrypt.hash(password, 10), profile.diet,
     normalizeAllergens(profile.allergens), at.city, profile.address, at.lat, at.lng, profile.budget],
  );
  if (!rows.length) throw new AppError("That email is already registered.", 409);
  return id;
}

export async function updateProfile(userId: string, input: ProfileInput): Promise<void> {
  const profile = profileSchema.parse(input);
  const at = await place(profile);
  const db = await getDb();
  await db.query(
    "UPDATE users SET diet=$2, allergens=$3, city=$4, address=$5, lat=$6, lng=$7, budget=$8 WHERE id=$1",
    [userId, profile.diet, normalizeAllergens(profile.allergens), at.city, profile.address, at.lat, at.lng, profile.budget],
  );
}

export async function checkPassword(email: string, password: string): Promise<string> {
  const db = await getDb();
  const [row] = await db.query<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM users WHERE email = $1",
    [email.trim().toLowerCase()],
  );
  if (!row || !(await bcrypt.compare(password, row.password_hash))) throw new AppError("Wrong email or password.", 401);
  return row.id;
}

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Tokens are random; only their hash is stored, so a database leak exposes none. */
export async function issueToken(userId: string, days = 60): Promise<string> {
  const token = `tw_${randomBytes(32).toString("base64url")}`;
  const db = await getDb();
  await db.query("INSERT INTO tokens (token_hash, user_id, expires_at) VALUES ($1,$2,$3)", [
    hash(token), userId, new Date(Date.now() + days * 86_400_000).toISOString(),
  ]);
  return token;
}

export async function revokeToken(token: string): Promise<void> {
  const db = await getDb();
  await db.query("DELETE FROM tokens WHERE token_hash = $1", [hash(token)]);
}

export async function userForToken(token: string | null | undefined): Promise<User | null> {
  if (!token) return null;
  const db = await getDb();
  const [row] = await db.query<User>(
    `SELECT ${USER_COLUMNS} FROM tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = $1 AND t.expires_at > now()`,
    [hash(token)],
  );
  return row ?? null;
}
