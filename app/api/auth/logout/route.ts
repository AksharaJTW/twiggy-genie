import { revokeToken } from "@/lib/auth";
import { handle, sessionCookie, tokenFrom } from "@/lib/http";

export const POST = handle(async (request) => {
  const token = tokenFrom(request);
  if (token) await revokeToken(token);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie("", 0) } });
});
