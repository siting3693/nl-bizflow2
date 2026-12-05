import "server-only";
import { cookies } from "next/headers";
import { findOwnerProfile } from "@/server/guards";
import { getSessionFrom } from "@/server/session";
import { jsonError, jsonOk, handleAuthError } from "@/server/auth-errors";

/**
 * GET /api/auth/owner-profile-check
 *
 * Server-side answer to "does the currently authenticated identity hold an
 * owner profile?" — the client never decides roles itself.
 */
export async function GET() {
  try {
    const cookieStore = await cookies();
    const session = await getSessionFrom(cookieStore);
    if (!session) {
      console.warn("[auth:owner-profile-check] session cookie missing or invalid");
      return jsonError("Session was not established.", 401);
    }
    const profile = await findOwnerProfile(session.identity.uid);
    return jsonOk({
      exists: profile?.status === "active",
      emailVerified: session.identity.emailVerified,
    });
  } catch (error) {
    return handleAuthError(error, "owner-profile-check");
  }
}
