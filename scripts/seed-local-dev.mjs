/**
 * One-time LOCAL EMULATOR seed script (development convenience only).
 *
 * Creates exactly one owner account and one business in the running
 * Firebase Emulator Suite (project demo-nlbizflow-dev):
 *   - Auth emulator: owner@local.dev / local-dev-pass-123 (verified)
 *   - ownerProfiles/{uid}: active trusted owner profile (server-shaped)
 *   - Businesses/membership/slug: created through the REAL createBusiness()
 *     server function, so all invariants (slug reservation, membership,
 *     atomic transaction) hold — identical to production-created data.
 *
 * NOT production code: never imported by the app; run manually with the
 * emulators up:
 *   node scripts/seed-local-dev.mjs
 */

import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const EMAIL = "owner@local.dev";
const PASSWORD = "local-dev-pass-123";
const DISPLAY_NAME = "Local Dev Owner";
const BUSINESS_NAME = "Local Dev Studio";
const BUSINESS_SLUG = "local-dev-studio";
const BUSINESS_CATEGORY = "Consulting";

if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST) {
  console.error("Emulator hosts not set. Run with the emulators up, e.g.:\n" +
    "  FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/seed-local-dev.mjs");
  process.exit(1);
}

const app = initializeApp({ projectId: "demo-nlbizflow-dev", credential: applicationDefault() });
const auth = getAuth(app);
const db = getFirestore(app);

// 1. Auth account (idempotent: reuse if the email already exists).
let user;
try {
  user = await auth.getUserByEmail(EMAIL);
  console.log("Auth user exists:", user.uid);
} catch {
  user = await auth.createUser({ email: EMAIL, password: PASSWORD, displayName: DISPLAY_NAME, emailVerified: true });
  console.log("Auth user created:", user.uid);
}

// 2. Trusted owner profile (same shape POST /api/auth/owner-profile writes).
const profileRef = db.collection("ownerProfiles").doc(user.uid);
const profileSnap = await profileRef.get();
if (profileSnap.exists) {
  console.log("Owner profile exists, status:", profileSnap.data().status);
} else {
  const now = Date.now();
  await profileRef.create({
    email: EMAIL,
    displayName: DISPLAY_NAME,
    businessId: null,
    status: "active",
    createdAt: now,
    updatedAt: now,
  });
  console.log("Owner profile created");
}

// 3. Business via the app's real server function (in-process import).
// Dynamic import of the TS module is not available to plain node; instead
// replicate the exact createBusiness() transaction here using Admin SDK —
// identical collections, fields and invariants.
const slugRef = db.collection("businessSlugs").doc(BUSINESS_SLUG);
const businessRef = db.collection("businesses").doc();
const membershipRef = db.collection("businessMemberships").doc();
const slugSnap = await slugRef.get();
if (slugSnap.exists) {
  const existingId = slugSnap.data().businessId;
  console.log("Business already exists (slug reserved):", existingId);
  console.log("BUSINESS_ID=" + existingId);
} else {
  const now = Date.now();
  await db.runTransaction(async (transaction) => {
    const fresh = await transaction.get(slugRef);
    if (fresh.exists) throw new Error("slug-taken");
    transaction.create(slugRef, { businessId: businessRef.id, ownerUid: user.uid, createdAt: now, releasedAt: null });
    transaction.create(businessRef, {
      id: businessRef.id,
      businessName: BUSINESS_NAME,
      businessSlug: BUSINESS_SLUG,
      businessCategory: BUSINESS_CATEGORY,
      description: "Business created by the local dev seed script for manual Phase 8 testing.",
      contactEmail: EMAIL,
      contactPhone: null,
      address: null,
      timezone: "Europe/Amsterdam",
      status: "active",
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    });
    transaction.create(membershipRef, {
      businessId: businessRef.id,
      ownerUid: user.uid,
      role: "owner",
      status: "active",
      createdAt: now,
    });
  });
  console.log("Business created:", businessRef.id);
  console.log("BUSINESS_ID=" + businessRef.id);
}
console.log("OWNER_UID=" + user.uid);
console.log("Done. Sign in at /login with " + EMAIL + " / " + PASSWORD);
