"use client";

/**
 * Client-side authentication actions.
 *
 * Global identity model: every method authenticates against the SAME global
 * Firebase project. Customers use Google only; owners use email/password or
 * Google. Roles (customer/owner) are separate server-side records — none of
 * these functions grant or carry roles themselves.
 *
 * CSRF: all POSTs to /api/auth/* echo the nlbf_csrf cookie value in the
 * X-CSRF-Token header (double-submit pattern).
 */

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  sendEmailVerification,
  GoogleAuthProvider,
  OAuthProvider,
  signOut,
  linkWithCredential,
  type Auth,
  type UserCredential,
} from "firebase/auth";
import type { FirebaseError } from "firebase/app";
import { getProjectAuth, isFirebaseClientConfigured } from "@/lib/firebase/client";

/* ── CSRF plumbing ────────────────────────────────────────────── */

function readCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((c) => c.startsWith("nlbf_csrf="));
  return match ? decodeURIComponent(match.split("=")[1]) : null;
}

async function ensureCsrfToken(): Promise<string> {
  const existing = readCsrfCookie();
  if (existing) return existing;
  const response = await fetch("/api/auth/csrf");
  const data = (await response.json()) as { csrfToken?: string };
  return data.csrfToken ?? "";
}

async function postAuth(path: string, body: unknown): Promise<{
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
}> {
  const csrfToken = await ensureCsrfToken();
  const response = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: response.ok, status: response.status, data };
}

/** Exchange the current Firebase ID token for an httpOnly session cookie. */
async function exchangeSession(): Promise<{
  ok: boolean;
  needsVerification?: boolean;
  error?: string;
}> {
  const auth = getProjectAuth();
  const user = auth.currentUser;
  if (!user) return { ok: false, error: "Sign-in did not complete." };
  const idToken = await user.getIdToken();
  const result = await postAuth("/api/auth/session", { idToken });
  if (!result.ok) {
    if (result.data.code === "EMAIL_VERIFICATION_REQUIRED") {
      return { ok: false, needsVerification: true, error: result.data.error as string };
    }
    return { ok: false, error: (result.data.error as string) ?? "Sign-in failed." };
  }
  return { ok: true };
}

/* ── Google Sign-In (customers AND owners — same global identity) ── */

export interface GoogleSignInResult {
  ok: boolean;
  /** Set when Google sign-in succeeded but the caller must handle next steps. */
  uid?: string;
  email?: string | null;
  isNewUser?: boolean;
  needsPasswordLink?: boolean;
  conflictEmail?: string | null;
  error?: string;
}

/**
 * Sign in with Google against the global project. Used by both the customer
 * entry point and owner flows. Resolves the SAME Firebase UID for the same
 * Google account everywhere; provider conflicts surface safely via
 * `mapClientError` (account-exists-with-different-credential).
 */
export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const auth: Auth = getProjectAuth();
    const provider = new GoogleAuthProvider();
    const credential: UserCredential = await signInWithPopup(auth, provider);
    return {
      ok: true,
      uid: credential.user.uid,
      email: credential.user.email,
      // Additional provider data present on the very first Google sign-in.
      isNewUser: (credential.user.metadata as { creationTime?: string }).creationTime !== undefined && credential.user.providerData.length === 1,
    };
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "auth/account-exists-with-different-credential") {
      const firebaseError = error as FirebaseError;
      const pending = GoogleAuthProvider.credentialFromError(firebaseError);
      if (pending && typeof sessionStorage !== "undefined") {
        sessionStorage.setItem("nlbf_pending_google_credential", JSON.stringify(pending.toJSON()));
      }
      const customData = (firebaseError as FirebaseError & {
        customData?: { email?: string };
      }).customData;
      return {
        ok: false,
        needsPasswordLink: true,
        conflictEmail: customData?.email ?? null,
        error: "Google is linked to an existing account with a different sign-in method.",
      };
    }
    return { ok: false, error: mapClientError(error) };
  }
}

/* ── Customer flow ────────────────────────────────────────────── */

/** Customer: Google only. Establishes the session; no role is granted. */
export async function customerGoogleSignIn(): Promise<{ ok: boolean; error?: string }> {
  const signIn = await signInWithGoogle();
  if (!signIn.ok) return { ok: false, error: signIn.error };
  return exchangeSession();
}

/* ── Owner flows ──────────────────────────────────────────────── */

export interface OwnerRegisterInput {
  email: string;
  password: string;
  displayName: string;
}

/**
 * Owner registration via email/password. Creates the Firebase identity (or
 * reuses the existing global one), but does not send verification email or
 * create protected owner state until the user explicitly requests verification.
 */
export async function registerOwner(
  input: OwnerRegisterInput
): Promise<{ ok: boolean; needsVerification?: boolean; uid?: string; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const auth = getProjectAuth();
    const credential = await createUserWithEmailAndPassword(
      auth,
      input.email,
      input.password
    );
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem("nlbf_pending_owner_display_name", input.displayName);
    }
    return {
      ok: true,
      uid: credential.user.uid,
    };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

/**
 * Owner login with email/password.
 * On EMAIL_VERIFICATION_REQUIRED, stashes nothing — the caller routes to
 * /verify-email with the email as a display parameter.
 */
export async function loginOwner(
  email: string,
  password: string
): Promise<{ ok: boolean; needsVerification?: boolean; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    await signInWithEmailAndPassword(getProjectAuth(), email, password);
    return await exchangeSession();
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

/**
 * Verification continuation: reload the Firebase user profile (picks up the
 * updated email_verified claim) and re-exchange a fresh token. The server
 * makes the final decision; no password is retained anywhere.
 */
export async function refreshSessionAfterVerification(): Promise<{
  ok: boolean;
  signedOut?: boolean;
}> {
  const auth = getProjectAuth();
  const user = auth.currentUser;
  if (!user) return { ok: false, signedOut: true };
  try {
    await user.reload();
    if (!user.emailVerified) return { ok: false, signedOut: false };
    const idToken = await user.getIdToken(true);
    const displayName =
      typeof sessionStorage !== "undefined"
        ? sessionStorage.getItem("nlbf_pending_owner_display_name") ?? undefined
        : undefined;
    const provision = await postAuth("/api/auth/owner-profile", {
      idToken,
      displayName,
    });
    if (!provision.ok) return { ok: false, signedOut: false };
    const session = await exchangeSession();
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem("nlbf_pending_owner_display_name");
    }
    return { ok: session.ok, signedOut: false };
  } catch {
    return { ok: false, signedOut: false };
  }
}

/**
 * Owner sign-in via Google. Same global UID as any customer usage. If no
 * owner profile exists yet, the caller should route to owner registration;
 * this function reports whether a profile exists via `hasOwnerProfile`
 * (server-decided, not client-trusted).
 */
export async function ownerGoogleSignIn(): Promise<{
  ok: boolean;
  hasOwnerProfile?: boolean;
  uid?: string;
  needsPasswordLink?: boolean;
  conflictEmail?: string | null;
  error?: string;
}> {
  const signIn = await signInWithGoogle();
  if (!signIn.ok) {
    return {
      ok: false,
      needsPasswordLink: signIn.needsPasswordLink,
      conflictEmail: signIn.conflictEmail,
      error: signIn.error,
    };
  }
  const session = await exchangeSession();
  if (!session.ok) return { ok: false, uid: signIn.uid, error: session.error };
  const profile = await checkOwnerProfile();
  return { ok: true, hasOwnerProfile: profile.exists, uid: signIn.uid };
}

/** Ask the server whether the signed-in identity has an owner profile. */
export async function checkOwnerProfile(): Promise<{ exists: boolean }> {
  try {
    const response = await fetch("/api/auth/owner-profile-check");
    if (!response.ok) return { exists: false };
    const data = (await response.json()) as { exists?: boolean };
    return { exists: data.exists === true };
  } catch {
    return { exists: false };
  }
}

/**
 * Link the Google provider to an existing email/password owner account.
 * Requires recent login (Firebase enforces re-auth where needed). Preserves
 * the existing UID and account data — never merges separate accounts.
 */
export async function linkGoogleToOwner(): Promise<{
  ok: boolean;
  uidPreserved?: boolean;
  error?: string;
}> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const auth = getProjectAuth();
    const user = auth.currentUser;
    if (!user) return { ok: false, error: "Not signed in." };
    const raw =
      typeof sessionStorage !== "undefined"
        ? sessionStorage.getItem("nlbf_pending_google_credential")
        : null;
    if (!raw) return { ok: false, error: "The Google sign-in attempt expired. Try Google sign-in again." };
    const originalUid = user.uid;
    const credential = OAuthProvider.credentialFromJSON(JSON.parse(raw));
    await linkWithCredential(user, credential);
    if (user.uid !== originalUid) {
      return { ok: false, uidPreserved: false, error: "The Firebase UID changed during linking. Linking was stopped." };
    }
    await user.getIdToken(true);
    const session = await exchangeSession();
    if (!session.ok) return { ok: false, uidPreserved: true, error: session.error };
    const profile = await checkOwnerProfile();
    if (!profile.exists) {
      return {
        ok: false,
        uidPreserved: true,
        error: "Google was linked, but no trusted owner profile exists for this account.",
      };
    }
    sessionStorage.removeItem("nlbf_pending_google_credential");
    return { ok: true, uidPreserved: true };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

/** Resend the verification email (rate-limited client-side by disabling). */
export async function resendVerificationEmail(): Promise<{ ok: boolean; error?: string }> {
  const user = getProjectAuth().currentUser;
  if (!user) return { ok: false, error: "Not signed in." };
  try {
    await sendEmailVerification(user);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

/** Send the initial verification email only after the user requests it. */
export async function sendVerificationEmail(): Promise<{ ok: boolean; error?: string }> {
  const user = getProjectAuth().currentUser;
  if (!user) return { ok: false, error: "Not signed in." };
  try {
    await sendEmailVerification(user);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

/** Owner password reset. Generic success regardless of account existence. */
export async function resetOwnerPassword(email: string): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    await sendPasswordResetEmail(getProjectAuth(), email);
    return { ok: true };
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "auth/network-request-failed") {
      return { ok: false, error: "Network problem. Check your connection and try again." };
    }
    if (code === "auth/operation-not-allowed") {
      return { ok: false, error: "Password reset is not available yet." };
    }
    // Generic success — do not reveal whether the email is registered.
    return { ok: true };
  }
}

/** Logout: clears the session cookie and revokes the Firebase session. */
export async function logout(): Promise<void> {
  try {
    await signOut(getProjectAuth());
  } finally {
    await postAuth("/api/auth/logout", {});
  }
}

function mapClientError(error: unknown): string {
  const code = (error as { code?: string }).code ?? "";
  const messages: Record<string, string> = {
    "auth/invalid-email": "Enter a valid email address.",
    "auth/email-already-in-use":
      "An account with this email already exists. Try signing in instead.",
    "auth/weak-password": "Choose a stronger password (at least 8 characters).",
    "auth/missing-password": "Enter your password.",
    "auth/invalid-credential": "Incorrect email or password.",
    "auth/wrong-password": "Incorrect email or password.",
    "auth/user-not-found": "No account found with this email.",
    "auth/user-disabled": "This account has been disabled. Contact support for help.",
    "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
    "auth/network-request-failed": "Network problem. Check your connection and try again.",
    "auth/operation-not-allowed": "This sign-in method is not available yet.",
    "auth/unauthorized-domain": "This website domain is not authorised for sign-in yet.",
    "auth/popup-closed-by-user": "Sign-in was cancelled.",
    "auth/cancelled-popup-request": "Sign-in was cancelled.",
    "auth/popup-blocked": "Your browser blocked the sign-in window. Allow popups and try again.",
    "auth/account-exists-with-different-credential":
      "An account already exists with this email using a different sign-in method. Sign in with your original method first, then link Google from your account settings.",
    "auth/credential-already-in-use":
      "This Google account is already linked to another account.",
    "auth/requires-recent-login": "For security, please sign in again before continuing.",
    "auth/invalid-verification-code": "Invalid verification link.",
    "auth/invalid-api-key": "Authentication is not configured correctly.",
  };
  return messages[code] ?? "Something went wrong. Please try again.";
}
