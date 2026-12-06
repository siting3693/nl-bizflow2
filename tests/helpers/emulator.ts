/**
 * Shared emulator test harness.
 *
 * Runs entirely against the Firebase Emulator Suite (Auth :9099, Firestore
 * :8080) with a test-only demo project — no production connection is possible.
 * Exercises the REAL server modules (session verification, guards, CSRF,
 * owner profile provisioning) with emulator-issued identities.
 */

import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore, type Query, type DocumentData } from "firebase-admin/firestore";
import type { App } from "firebase-admin/app";

export const TEST_PROJECT_ID = "demo-nlbizflow-test";

let testApp: App | null = null;

export function getTestAdmin(): { auth: Auth; db: Firestore; app: App } {
  if (!testApp) {
    if (
      process.env.FIREBASE_AUTH_EMULATOR_HOST == null ||
      process.env.FIRESTORE_EMULATOR_HOST == null
    ) {
      throw new Error(
        "Emulator hosts not set — tests must run with `npm run test:emulators`."
      );
    }
    testApp = initializeApp({
      projectId: TEST_PROJECT_ID,
      credential: applicationDefault(),
    });
  }
  return { auth: getAuth(testApp), db: getFirestore(testApp), app: testApp };
}

export interface Identity {
  uid: string;
  email: string;
  idToken: string;
  sessionCookie: string;
}

export interface Identity {
  uid: string;
  email: string;
  idToken: string;
  sessionCookie: string;
}

export interface TestIdentities {
  customerA: Identity;
  customerB: Identity;
  ownerA: Identity;
  ownerB: Identity;
  ownerUnverified: Pick<Identity, "uid" | "email" | "idToken">;
  ownerNoProfile: Identity;
  admin: Identity;
  plainUser: Identity;
}

/**
 * Seed representative identities for the global-identity architecture:
 * - customerA/customerB: Google-provider accounts (same person could reuse
 *   the email across roles later — global identity).
 * - ownerA/ownerB: email/password, verified, with active owner profiles.
 * - ownerUnverified: email/password but UNVERIFIED (must fail owner guard).
 * - ownerNoProfile: verified Google account WITHOUT an owner profile
 *   (authentication alone must not grant owner access).
 * - admin: project-level user with platform_admin custom claim.
 * - plainUser: authenticated user with no roles at all.
 */
export async function seedTestIdentities(): Promise<TestIdentities> {
  const { auth, db } = getTestAdmin();

  const [customerA, customerB, ownerA, ownerB, ownerUnverified, ownerNoProfile, adminUser, plainUser] =
    await Promise.all([
      auth.createUser({ email: "customer-a@test.local", password: "pass-123456", emailVerified: true }),
      auth.createUser({ email: "customer-b@test.local", password: "pass-123456", emailVerified: true }),
      auth.createUser({ email: "owner-a@test.local", password: "pass-123456", emailVerified: true }),
      auth.createUser({ email: "owner-b@test.local", password: "pass-123456", emailVerified: true }),
      auth.createUser({ email: "unverified@test.local", password: "pass-123456", emailVerified: false }),
      auth.createUser({ email: "google-no-profile@test.local", password: "pass-123456", emailVerified: true }),
      auth.createUser({ email: "admin@test.local", password: "pass-123456", emailVerified: true }),
      auth.createUser({ email: "plain@test.local", password: "pass-123456", emailVerified: true }),
    ]);
  await auth.setCustomUserClaims(adminUser.uid, { platform_admin: true });

  // Owner profiles (trusted server-side records) — only for ownerA/ownerB.
  const now = Date.now();
  await Promise.all([
    db.collection("ownerProfiles").doc(ownerA.uid).set({
      email: "owner-a@test.local",
      displayName: "Owner A",
      businessId: null,
      status: "active",
      createdAt: now,
      updatedAt: now,
    }),
    db.collection("ownerProfiles").doc(ownerB.uid).set({
      email: "owner-b@test.local",
      displayName: "Owner B",
      businessId: null,
      status: "active",
      createdAt: now,
      updatedAt: now,
    }),
  ]);

  // Real ID tokens via password sign-in (emulator REST API).
  const [tokA, tokB, tokOA, tokOB, tokUV, tokGNP, tokAdm, tokPlain] = await Promise.all([
    passwordSignIn("customer-a@test.local", "pass-123456"),
    passwordSignIn("customer-b@test.local", "pass-123456"),
    passwordSignIn("owner-a@test.local", "pass-123456"),
    passwordSignIn("owner-b@test.local", "pass-123456"),
    passwordSignIn("unverified@test.local", "pass-123456"),
    passwordSignIn("google-no-profile@test.local", "pass-123456"),
    passwordSignIn("admin@test.local", "pass-123456"),
    passwordSignIn("plain@test.local", "pass-123456"),
  ]);

  // Firebase session cookies via the REAL createSessionCookie path.
  const [scA, scB, scOA, scOB, scGNP, scAdm, scPlain] = await Promise.all([
    auth.createSessionCookie(tokA, { expiresIn: 60 * 60 * 1000 }),
    auth.createSessionCookie(tokB, { expiresIn: 60 * 60 * 1000 }),
    auth.createSessionCookie(tokOA, { expiresIn: 60 * 60 * 1000 }),
    auth.createSessionCookie(tokOB, { expiresIn: 60 * 60 * 1000 }),
    auth.createSessionCookie(tokGNP, { expiresIn: 60 * 60 * 1000 }),
    auth.createSessionCookie(tokAdm, { expiresIn: 60 * 60 * 1000 }),
    auth.createSessionCookie(tokPlain, { expiresIn: 60 * 60 * 1000 }),
  ]);

  return {
    customerA: { uid: customerA.uid, email: "customer-a@test.local", idToken: tokA, sessionCookie: scA },
    customerB: { uid: customerB.uid, email: "customer-b@test.local", idToken: tokB, sessionCookie: scB },
    ownerA: { uid: ownerA.uid, email: "owner-a@test.local", idToken: tokOA, sessionCookie: scOA },
    ownerB: { uid: ownerB.uid, email: "owner-b@test.local", idToken: tokOB, sessionCookie: scOB },
    ownerUnverified: { uid: ownerUnverified.uid, email: "unverified@test.local", idToken: tokUV },
    ownerNoProfile: { uid: ownerNoProfile.uid, email: "google-no-profile@test.local", idToken: tokGNP, sessionCookie: scGNP },
    admin: { uid: adminUser.uid, email: "admin@test.local", idToken: tokAdm, sessionCookie: scAdm },
    plainUser: { uid: plainUser.uid, email: "plain@test.local", idToken: tokPlain, sessionCookie: scPlain },
  };
}

/** Sign in via the Auth emulator REST API; returns the real ID token. */
export async function passwordSignIn(email: string, password: string): Promise<string> {
  const response = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key-for-emulator",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  );
  if (!response.ok) {
    throw new Error(`Password sign-in failed for ${email}: ${response.status}`);
  }
  const data = (await response.json()) as { idToken: string };
  return data.idToken;
}

/** Wipe emulator state between test files for isolation. */
export async function clearEmulatorData(): Promise<void> {
  const { db, auth } = getTestAdmin();
  const collections = await db.listCollections();
  await Promise.all(collections.map((c) => deleteCollection(db, c.path)));
  const page = await auth.listUsers(500);
  if (page.users.length > 0) {
    await auth.deleteUsers(page.users.map((u) => u.uid));
  }
}

async function deleteCollection(
  db: Firestore,
  path: string,
  batchSize = 100
): Promise<void> {
  const query = db.collection(path).limit(batchSize);
  return new Promise((resolve, reject) => {
    deleteQueryBatch(db, query, batchSize, resolve, reject);
  });
}

async function deleteQueryBatch(
  db: Firestore,
  query: Query<DocumentData>,
  batchSize: number,
  resolve: () => void,
  reject: (error: Error) => void
): Promise<void> {
  try {
    const snapshot = await query.get();
    if (snapshot.size === 0) return resolve();
    const batch = db.batch();
    snapshot.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    process.nextTick(() => {
      deleteQueryBatch(db, query, batchSize, resolve, reject);
    });
  } catch (error) {
    reject(error as Error);
  }
}
