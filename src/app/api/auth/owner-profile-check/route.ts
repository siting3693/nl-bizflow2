import "server-only";
import { cookies } from "next/headers";
import { findOwnerProfile } from "@/server/guards";
import { getSessionFrom } from "@/server/session";
import { jsonOk, handleAuthError } from "@/server/auth-errors";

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
      return Response.json(
        { ok: false, error: "A valid session is required." },
        { status: 401 }
      );
    }
    const profile = await findOwnerProfile(session.identity.uid);
    return jsonOk({
      exists: profile?.status === "active",
      emailVerified: session.identity.emailVerified,
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 5
    ) {
      console.error(
        "[auth:owner-profile-check] Firestore database was not found",
        error
      );
      return Response.json(
        {
          ok: false,
          error:
            "Owner profile storage is unavailable for this Firebase project. Ask the Firebase administrator to initialize Cloud Firestore, then try again.",
        },
        { status: 503 }
      );
    }
    return handleAuthError(error, "owner-profile-check");
  }
}
