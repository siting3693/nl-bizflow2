/**
 * SERVER-ONLY Firebase Admin entry point.
 *
 * SECURITY BOUNDARY: never import from client components or any module that
 * reaches the browser bundle. The `server-only` package makes accidental
 * client imports a build-time error.
 *
 * Identity model: ONE global Firebase Auth project serves customers (Google
 * only), business owners (email/password or Google) and platform admins.
 * There is no Identity Platform multi-tenancy. Business-level data isolation
 * is enforced separately via Firestore rules and server-side checks.
 */

import "server-only";
import { initializeApp, cert, getApps, applicationDefault, type App, type Credential } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

let adminApp: App | null = null;

/** Thrown when Admin credentials are missing/invalid — a setup problem, not a user error. */
export class FirebaseAdminConfigError extends Error {}

export function isAdminConfigured(): boolean {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON && process.env.FIREBASE_PROJECT_ID
  );
}

/** Emulator mode (used by the automated test suite only). */
export function isEmulatorMode(): boolean {
  return Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
}

/** Lazily initialise the Admin SDK exactly once per server process. */
function getAdminApp(): App {
  if (adminApp) return adminApp;
  if (getApps().length > 0) {
    adminApp = getApps()[0];
    return adminApp;
  }

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const projectId = process.env.FIREBASE_PROJECT_ID;

  if (isEmulatorMode()) {
    // Emulator: no credentials needed; requests stay on the local emulator.
    adminApp = initializeApp({
      projectId: projectId ?? "demo-nlbizflow-test",
      credential: applicationDefault(),
    });
    return adminApp;
  }

  if (!serviceAccountJson || !projectId) {
    throw new FirebaseAdminConfigError(
      "Firebase Admin is not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON and FIREBASE_PROJECT_ID."
    );
  }

  let credentials: Credential;
  try {
    credentials = cert(JSON.parse(serviceAccountJson));
  } catch {
    throw new FirebaseAdminConfigError(
      "FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON."
    );
  }

  adminApp = initializeApp({ credential: credentials, projectId });
  return adminApp;
}

export function getProjectAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminDb(): Firestore {
  return getFirestore(getAdminApp());
}

export interface DecodedIdentity {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  /** Firebase sign-in provider of the token, e.g. "google.com" / "password". */
  signInProvider: string;
}
