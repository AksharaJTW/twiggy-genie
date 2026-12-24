import { z } from "zod";
import { checkPassword, issueToken } from "@/lib/auth";
import { handle, sessionCookie } from "@/lib/http";

const body = z.object({ email: z.string().email(), password: z.string().max(72) });

export const POST = handle(async (request) => {
  const { email, password } = body.parse(await request.json());
  const token = await issueToken(await checkPassword(email, password));
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie(token) } });
});
