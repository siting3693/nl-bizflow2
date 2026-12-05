import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getProjectAuth } from "@/lib/firebase/admin";
import {
  sessionCookieOptions,
  SESSION_MAX_AGE_SECONDS,
  SESSION_COOKIE,
} from "@/server/session";
import { validateCsrf, ensureCsrfCookie } from "@/server/csrf";
import { jsonError, jsonOk, handleAuthError } from "@/server/auth-errors";
import { parseJsonBody } from "@/server/request-validation";
import { z } from "zod";

/**
 * POST /api/auth/session
 *
 * Exchanges a freshly obtained Firebase ID token (from Google Sign-In or
 * email/password login) for an httpOnly Firebase session cookie (up to 14
 * days, unlike 1-hour ID tokens). One global session cookie — the identity
 * is global and intentionally not business-scoped.
 *
 * Session issuance establishes authentication only. Email verification is
 * required when a new owner registration is activated, not for sign-in.
 * No role is granted here: roles are separate server-side records checked by
 * guards when protected resources are accessed.
 *
 * CSRF: double-submit cookie validation (X-CSRF-Token header must match the
 * nlbf_csrf cookie).
 */

const bodySchema = z.object({
  idToken: z.string().min(10),
  /** Where the client wants to land after the session is established. */
  redirectTo: z.string().startsWith("/").max(200).optional(),
});

export async function POST(request: NextRequest) {
  try {
    validateCsrf(request);
    const body = await parseJsonBody(request, bodySchema);
    if (!body) return jsonError("Invalid request.", 400);

    // Verify the ID token server-side: signature, issuer/audience, expiry,
    // and revocation status.
    const decoded = await getProjectAuth().verifyIdToken(body.idToken, true);

    const sessionCookie = await getProjectAuth().createSessionCookie(body.idToken, {
      expiresIn: SESSION_MAX_AGE_SECONDS * 1000,
    });

    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE, sessionCookie, sessionCookieOptions());
    await ensureCsrfCookie();

    return jsonOk({
      uid: decoded.uid,
      email: decoded.email ?? null,
      redirectTo: body.redirectTo ?? "/",
    });
  } catch (error) {
    return handleAuthError(error, "session");
  }
}
