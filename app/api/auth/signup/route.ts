import { z } from "zod";
import { createUser, issueToken, profileSchema } from "@/lib/auth";
import { handle, sessionCookie } from "@/lib/http";

const body = profileSchema.extend({ email: z.string().email(), password: z.string().min(8).max(72) });

export const POST = handle(async (request) => {
  const { email, password, ...profile } = body.parse(await request.json());
  const token = await issueToken(await createUser(email, password, profile));
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie(token) } });
});
