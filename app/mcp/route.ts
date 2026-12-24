import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { userForToken } from "@/lib/auth";
import { tokenFrom } from "@/lib/http";
import { createMcpServer } from "@/lib/mcp";

export const runtime = "nodejs";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function error(status: number, message: string, headers: Record<string, string> = {}) {
  return Response.json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }, { status, headers: { ...CORS, ...headers } });
}

/** Stateless Streamable HTTP: each request is authenticated and served on its own. */
export async function POST(request: Request) {
  // Bearer header only: the browser cookie is not accepted here, which rules out CSRF.
  if (!request.headers.get("authorization")) return error(401, "Missing bearer token.", { "WWW-Authenticate": "Bearer" });
  const user = await userForToken(tokenFrom(request));
  if (!user) return error(401, "Invalid or expired token.", { "WWW-Authenticate": "Bearer" });

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = createMcpServer({ user });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  for (const [key, value] of Object.entries(CORS)) response.headers.set(key, value);
  return response;
}

export const GET = () => error(405, "Use POST.", { Allow: "POST, OPTIONS" });
export const DELETE = GET;
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
