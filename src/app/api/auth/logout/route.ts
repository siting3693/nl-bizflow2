import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getProjectAuth } from "@/lib/firebase/admin";
import { getSessionFrom, SESSION_COOKIE } from "@/server/session";
import { validateCsrf, clearCsrfCookie } from "@/server/csrf";
import { jsonOk, handleAuthError } from "@/server/auth-errors";

/**
 * POST /api/auth/logout
 *
 * Invalidates the application session: revokes the user's Firebase refresh
 * tokens (so the session cookie fails the checkRevoked verification on every
 * subsequent read) and clears the session and CSRF cookies.
 *
 * Requires a valid session + CSRF token; an unauthenticated logout attempt is
 * a safe no-op (nothing to revoke, nothing to clear) without revealing
 * whether a session existed.
 */
export async function POST(request: NextRequest) {
  try {
    validateCsrf(request);

    const cookieStore = await cookies();
    const session = await getSessionFrom(cookieStore);
    if (session) {
      try {
        await getProjectAuth().revokeRefreshTokens(session.identity.uid);
      } catch {
        // User may have been deleted concurrently; cookie clearing still applies.
      }
    }
    cookieStore.delete(SESSION_COOKIE);
    await clearCsrfCookie();
    return jsonOk();
  } catch (error) {
    return handleAuthError(error, "logout");
  }
}
