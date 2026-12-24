// Shared plumbing for API routes: who is calling, and turning errors into JSON.
import { ZodError } from "zod";
import { userForToken, type User } from "./auth";
import { AppError } from "./errors";

export const SESSION_COOKIE = "twiggy_session";

export function tokenFrom(request: Request): string | null {
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (bearer) return bearer.trim();
  const cookie = request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`))?.[1];
  return cookie ?? null;
}

export async function requireUser(request: Request): Promise<User> {
  const user = await userForToken(tokenFrom(request));
  if (!user) throw new AppError("Please log in.", 401);
  return user;
}

export function sessionCookie(token: string, maxAgeSeconds = 60 * 86400): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}${secure}`;
}

export function handle(fn: (request: Request, params: Record<string, string>) => Promise<unknown>) {
  return async (request: Request, context: { params: Promise<Record<string, string>> }) => {
    try {
      const result = await fn(request, (await context?.params) ?? {});
      return result instanceof Response ? result : Response.json(result);
    } catch (error) {
      if (error instanceof AppError) return Response.json({ error: error.message }, { status: error.status });
      if (error instanceof ZodError) {
        return Response.json({ error: error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, { status: 400 });
      }
      if (error instanceof SyntaxError) return Response.json({ error: "Invalid JSON." }, { status: 400 });
      console.error(error);
      return Response.json({ error: "Server error." }, { status: 500 });
    }
  };
}
