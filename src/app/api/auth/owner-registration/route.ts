import type { NextRequest } from "next/server";
import { getAdminDb, getProjectAuth } from "@/lib/firebase/admin";
import { validateCsrf } from "@/server/csrf";
import { jsonError, jsonOk, handleAuthError } from "@/server/auth-errors";
import {
  parseJsonBody,
  displayNameSchema,
  z,
} from "@/server/request-validation";
import {
  COLLECTIONS,
  type PendingOwnerRegistration,
} from "@/types/firestore";

const bodySchema = z.object({
  idToken: z.string().min(10),
  displayName: displayNameSchema,
});

/** Record an owner-registration intent without granting owner access. */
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
      return jsonError(
        "Owner registration requires an email and password account.",
        403
      );
    }

    const db = getAdminDb();
    const profileRef = db.collection(COLLECTIONS.ownerProfiles).doc(decoded.uid);
    const registrationRef = db
      .collection(COLLECTIONS.ownerRegistrations)
      .doc(decoded.uid);
    const now = Date.now();
    const pending: PendingOwnerRegistration = {
      ownerUid: decoded.uid,
      email: decoded.email,
      displayName: body.displayName,
      createdAt: now,
      updatedAt: now,
    };
    const outcome = await db.runTransaction(async (transaction) => {
      const [profile, registration] = await Promise.all([
        transaction.get(profileRef),
        transaction.get(registrationRef),
      ]);
      if (profile.exists) return "profile-exists";
      if (registration.exists) return "existing";
      transaction.create(registrationRef, pending);
      return "created";
    });

    if (outcome === "profile-exists") {
      return jsonError("An owner profile already exists for this account.", 409);
    }
    return jsonOk({ created: outcome === "created" });
  } catch (error) {
    return handleAuthError(error, "owner-registration");
  }
}