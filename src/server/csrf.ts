import "server-only";
import { randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { CSRF_COOKIE, CSRF_TOKEN_BYTES, getSessionFrom, type Session } from "@/server/session";

/**
 * CSRF protection for cookie-authenticated state-changing endpoints
 * (POST /api/auth/*).
 *
 * Strategy: double-submit cookie. The server sets a random CSRF cookie
 * (readable by the client so it can echo it in a header); state-changing
 * requests must carry the same value in the X-CSRF-Token header. A cross-site
 * attacker cannot read the cookie (site is different) nor set the header
 * (custom headers trigger CORS preflight, which fails for foreign origins).
 * SameSite=Lax on the session cookie adds a second layer.
 *
 * This is deliberately NOT purely client-side: the server compares values.
 */

export class CsrfError extends Error {
  constructor() {
    super("CSRF validation failed");
  }
}

export function generateCsrfToken(): string {
  return randomBytes(CSRF_TOKEN_BYTES).toString("hex");
}

function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/**
 * Validate a state-changing request. The CSRF cookie must be present on the
 * request and match the X-CSRF-Token header.
 */
export function validateCsrf(request: NextRequest): void {
  const cookieToken = request.cookies.get(CSRF_COOKIE)?.value;
  const headerToken = request.headers.get("x-csrf-token");
  if (!cookieToken || !headerToken || !constantTimeEqual(cookieToken, headerToken)) {
    throw new CsrfError();
  }
}

/** Issue a CSRF cookie if one is not already present (idempotent). */
export async function ensureCsrfCookie(): Promise<string> {
  const cookieStore = await cookies();
  const existing = cookieStore.get(CSRF_COOKIE)?.value;
  if (existing) return existing;
  const token = generateCsrfToken();
  cookieStore.set(CSRF_COOKIE, token, {
    httpOnly: false, // must be readable by the client to echo in the header
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24, // 1 day; refreshed opportunistically
  });
  return token;
}

/** Clear the CSRF cookie (on logout). */
export async function clearCsrfCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(CSRF_COOKIE);
}

/* ── Authorisation guards ─────────────────────────────────────── */

export class AuthzError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
  }
}

/**
 * Platform-administrator claim, read from the Auth user record via the
 * verified session. Custom claims are also embedded in verified tokens, but
 * reading the user record here keeps one authoritative check; either way it
 * is server-side only.
 */
export async function isAdminClaim(session: Session): Promise<boolean> {
  return session.isAdmin;
}

export async function requirePlatformAdminFrom(
  cookieSource: Parameters<typeof getSessionFrom>[0]
): Promise<Session> {
  const session = await getSessionFrom(cookieSource);
  if (!session) throw new AuthzError("Not authenticated", 401);
  if (!(await isAdminClaim(session))) {
    throw new AuthzError("Insufficient privileges", 403);
  }
  return session;
}
