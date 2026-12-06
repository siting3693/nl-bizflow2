/**
 * Trusted platform-administrator provisioning script (Node, run OUTSIDE the
 * app by an authorised operator):
 *
 *   node scripts/provision-admin.mjs grant <admin-uid>
 *   node scripts/provision-admin.mjs revoke <admin-uid>
 *
 * Requires FIREBASE_SERVICE_ACCOUNT_JSON (single-line JSON service account)
 * and FIREBASE_PROJECT_ID in the environment.
 *
 * Security properties:
 * - Runs only in a trusted server-side environment (never callable from a
 *   public client route).
 * - Verifies the target user exists before touching claims.
 * - Preserves unrelated existing custom claims.
 * - Safe to repeat (idempotent claim set).
 * - Requires explicit operator intent (subcommand + UID as arguments).
 */

import * as admin from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const [action, uid] = process.argv.slice(2);

if (!action || !uid || !["grant", "revoke"].includes(action)) {
  console.error(
    "Usage: node scripts/provision-admin.mjs <grant|revoke> <firebase-uid>"
  );
  process.exit(1);
}

const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
const projectId = process.env.FIREBASE_PROJECT_ID;
if (!serviceAccountJson || !projectId) {
  console.error(
    "Set FIREBASE_SERVICE_ACCOUNT_JSON (single-line JSON service account) and FIREBASE_PROJECT_ID."
  );
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(serviceAccountJson)),
  projectId,
});

try {
  // Verify the target user exists — never assign claims to a blind UID.
  const user = await getAuth().getUser(uid);
  const claims = { ...user.customClaims };

  if (action === "grant") {
    claims["platform_admin"] = true;
  } else {
    delete claims["platform_admin"];
  }

  await getAuth().setCustomUserClaims(uid, claims);

  // Read back to confirm; unrelated claims are preserved by construction
  // (we only added/removed the one key).
  const updated = await getAuth().getUser(uid);
  console.log(
    `${action === "grant" ? "Granted" : "Revoked"} platform_admin for ${user.email ?? uid} (${uid}).`
  );
  console.log("Current claims:", JSON.stringify(updated.customClaims ?? {}));
  console.log(
    action === "grant"
      ? "Note: the user must sign out and sign in again for the claim to appear in their token."
      : "Note: existing sessions may remain valid until token refresh; revocation takes effect on next verification."
  );
} catch (error) {
  console.error("Provisioning failed:", error.message ?? error);
  process.exit(1);
}
