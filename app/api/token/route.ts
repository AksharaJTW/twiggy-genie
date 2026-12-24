import { issueToken } from "@/lib/auth";
import { handle, requireUser } from "@/lib/http";

/** A logged-in user's personal token for connecting an MCP client. */
export const POST = handle(async (request) => {
  const user = await requireUser(request);
  return { token: await issueToken(user.id) };
});
