import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createUser, issueToken } from "@/lib/auth";
import { handle } from "@/lib/http";

const body = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).default([]),
  city: z.string(),
  budget: z.number().positive().default(500),
});

/** Required by the contest contract: a fresh user for automated tests. */
export const POST = handle(async (request) => {
  const profile = body.parse(await request.json());
  const userId = await createUser(`eval-${randomUUID()}@eval.invalid`, randomUUID(), {
    ...profile, budget: Math.round(profile.budget), address: "Eval test address",
  });
  return { token: await issueToken(userId, 7) };
});
