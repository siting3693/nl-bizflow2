import type { NextRequest } from "next/server";
import { getAdminDb, getProjectAuth } from "@/lib/firebase/admin";
import { validateCsrf } from "@/server/csrf";
import { jsonError, jsonOk, handleAuthError } from "@/server/auth-errors";
import { parseJsonBody, z } from "@/server/request-validation";
import {
  COLLECTIONS,
  type OwnerProfile,
  type PendingOwnerRegistration,
} from "@/types/firestore";

const bodySchema = z.object({
  idToken: z.string().min(10),
});

/** Promote a server-recorded registration only after Firebase verifies its email. */
export async function POST(request: NextRequest) {
  try {
    validateCsrf(request);
    const body = await parseJsonBody(request, bodySchema);
    if (!body) return jsonError("Invalid request.", 400);

    const decoded = await getProjectAuth().verifyIdToken(body.idToken, true);
    if (!decoded.email_verified || !decoded.email) {
      return Response.json(
        {
          ok: false,
          error: "Email verification required",
          code: "EMAIL_VERIFICATION_REQUIRED",
        },
        { status: 403 }
      );
    }
    const verifiedEmail = decoded.email;

    const db = getAdminDb();
    const profileRef = db.collection(COLLECTIONS.ownerProfiles).doc(decoded.uid);
    const registrationRef = db
      .collection(COLLECTIONS.ownerRegistrations)
      .doc(decoded.uid);

    const outcome = await db.runTransaction(async (transaction) => {
      const [profileSnapshot, registrationSnapshot] = await Promise.all([
        transaction.get(profileRef),
        transaction.get(registrationRef),
      ]);

      if (profileSnapshot.exists) {
        const profile = profileSnapshot.data() as OwnerProfile;
        return profile.status === "active" ? "existing" : "suspended";
      }
      if (!registrationSnapshot.exists) return "not-registered";

      const registration = registrationSnapshot.data() as PendingOwnerRegistration;
      if (
        registration.email.toLowerCase() !== verifiedEmail.toLowerCase()
      ) {
        return "email-mismatch";
      }

      const now = Date.now();
      transaction.create(profileRef, {
        email: verifiedEmail,
        displayName: registration.displayName,
        businessId: null,
        status: "active",
        createdAt: registration.createdAt,
        updatedAt: now,
      });
      transaction.delete(registrationRef);
      return "created";
    });

    if (outcome === "not-registered") {
      return jsonError("No pending owner registration exists for this account.", 403);
    }
    if (outcome === "email-mismatch") {
      return jsonError("The verified email does not match the pending registration.", 403);
    }
    if (outcome === "suspended") return jsonError("This account is not available.", 403);
    return jsonOk({ created: outcome === "created", ownerUid: decoded.uid });
  } catch (error) {
    return handleAuthError(error, "owner-profile");
  }
}
