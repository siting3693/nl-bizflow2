import "server-only";
import { ensureCsrfCookie } from "@/server/csrf";
import { cookies } from "next/headers";

/**
 * GET /api/auth/csrf
 *
 * Issues a CSRF token cookie (double-submit pattern) and returns the token
 * so the client can echo it in the X-CSRF-Token header on POST requests.
 * Idempotent: reuses an existing valid cookie.
 */
export async function GET() {
  const cookieStore = await cookies();
  const existing = cookieStore.get("nlbf_csrf")?.value;
  const token = existing ?? (await ensureCsrfCookie());
  return Response.json({ ok: true, csrfToken: token });
}
