import type { NextRequest } from "next/server";
import { getAdminDb, getProjectAuth } from "@/lib/firebase/admin";
import { validateCsrf } from "@/server/csrf";
import { jsonError, jsonOk, handleAuthError } from "@/server/auth-errors";
import { parseJsonBody, displayNameSchema, z } from "@/server/request-validation";
import { COLLECTIONS, type PendingOwnerRegistration } from "@/types/firestore";

const bodySchema = z.object({
  idToken: z.string().min(10),
  displayName: displayNameSchema,
});

/** Create a pending owner-registration record; this does not grant owner access. */
export async function POST(request: NextRequest) {
  try {
    validateCsrf(request);
    const body = await parseJsonBody(request, bodySchema);
    if (!body) return jsonError("Invalid request.", 400);

    const decoded = await getProjectAuth().verifyIdToken(body.idToken, true);
    if (
      decoded.firebase?.sign_in_provider !== "password" ||
      !decoded.email
    ) {
      return jsonError("Owner registration requires an email and password account.", 403);
    }

    const db = getAdminDb();
    const profileRef = db.collection(COLLECTIONS.ownerProfiles).doc(decoded.uid);
    const registrationRef = db
      .collection(COLLECTIONS.ownerRegistrations)
      .doc(decoded.uid);
    const [profile, registration] = await Promise.all([
      profileRef.get(),
      registrationRef.get(),
    ]);

    if (profile.exists) {
      return jsonError("An owner profile already exists for this account.", 409);
    }
    if (registration.exists) return jsonOk({ created: false });

    const now = Date.now();
    const pending: PendingOwnerRegistration = {
      ownerUid: decoded.uid,
      email: decoded.email,
      displayName: body.displayName,
      createdAt: now,
      updatedAt: now,
    };
    await registrationRef.create(pending);
    return jsonOk({ created: true });
  } catch (error) {
    return handleAuthError(error, "owner-registration");
  }
}
