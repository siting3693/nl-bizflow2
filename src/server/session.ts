import "server-only";
import { cookies } from "next/headers";
import { getProjectAuth, FirebaseAdminConfigError } from "@/lib/firebase/admin";

/**
 * Global session handling.
 *
 * ONE session cookie for the whole application — the Firebase identity is
 * global, so there is intentionally no per-business cookie (unlike the
 * previous per-tenant design). The client exchanges a fresh ID token for a
 * Firebase session cookie via POST /api/auth/session; every protected server
 * operation re-verifies it (checkRevoked=true), so revoked/expired sessions
 * fail safely.
 */

export const SESSION_COOKIE = "nlbf_session";
export const CSRF_COOKIE = "nlbf_csrf";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days (Firebase session-cookie maximum)
export const CSRF_TOKEN_BYTES = 32;

export interface SessionIdentity {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  signInProvider: string;
}

export interface Session {
  identity: SessionIdentity;
  isAdmin: boolean;
  /** Raw verified session cookie (for re-verification flows). */
  token: string;
}

/** Read the raw session cookie via an injectable cookie source. */
export function readSessionCookie(
  cookieSource: CookieReader
): string | null {
  return cookieSource.get(SESSION_COOKIE)?.value ?? null;
}

export interface CookieReader {
  get(name: string): { value: string } | undefined;
}

/**
 * Verify a Firebase session cookie and read the server-side admin claim.
 * Fails closed: invalid/expired/revoked → null. The admin claim is read from
 * the Auth user record (server-side source of truth), not from the cookie.
 */
export async function verifySession(
  sessionCookie: string
): Promise<Session | null> {
  try {
    const decoded = await getProjectAuth().verifySessionCookie(sessionCookie, true);
    const user = await getProjectAuth().getUser(decoded.uid);
    return {
      identity: {
        uid: decoded.uid,
        email: decoded.email ?? null,
        emailVerified: decoded.email_verified === true,
        signInProvider: decoded.firebase?.sign_in_provider ?? "",
      },
      isAdmin: user.customClaims?.["platform_admin"] === true,
      token: sessionCookie,
    };
  } catch (error) {
    if (error instanceof FirebaseAdminConfigError) throw error;
    return null;
  }
}

/** Read and verify the session for the current request context. */
export async function getSession(): Promise<Session | null> {
  const cookieStore = await cookies();
  return getSessionFrom(cookieStore);
}

export async function getSessionFrom(
  cookieSource: CookieReader
): Promise<Session | null> {
  const raw = readSessionCookie(cookieSource);
  if (!raw) return null;
  return verifySession(raw);
}

export interface SessionCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
}

export function sessionCookieOptions(): SessionCookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}
