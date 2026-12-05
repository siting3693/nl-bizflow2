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
  applyActionCode,
  checkActionCode,
  ActionCodeOperation,
  GoogleAuthProvider,
  signOut,
  linkWithCredential,
  type Auth,
  type AuthCredential,
  type User,
  type UserCredential,
} from "firebase/auth";
import type { FirebaseError } from "firebase/app";
import { getProjectAuth, isFirebaseClientConfigured } from "@/lib/firebase/client";

let pendingGoogleCredential: {
  credential: AuthCredential;
  email: string | null;
} | null = null;
let pendingOwnerDisplayName: string | null = null;

function getPendingOwnerDisplayName(): string | null {
  if (pendingOwnerDisplayName) return pendingOwnerDisplayName;
  try {
    return typeof sessionStorage === "undefined"
      ? null
      : sessionStorage.getItem("nlbf_pending_owner_display_name");
  } catch {
    return null;
  }
}

function clearPendingOwnerDisplayName(): void {
  pendingOwnerDisplayName = null;
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem("nlbf_pending_owner_display_name");
    }
  } catch {
    // The server profile was promoted successfully.
  }
}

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
async function exchangeSession(user = getProjectAuth().currentUser): Promise<{
  ok: boolean;
  needsVerification?: boolean;
  error?: string;
}> {
  if (!user) return { ok: false, error: "Sign-in did not complete." };
  try {
    const idToken = await user.getIdToken(true);
    const result = await postAuth("/api/auth/session", { idToken });
    if (!result.ok) {
      if (result.data.code === "EMAIL_VERIFICATION_REQUIRED") {
        return {
          ok: false,
          needsVerification: true,
          error: result.data.error as string,
        };
      }
      return {
        ok: false,
        error: (result.data.error as string) ?? "Sign-in failed.",
      };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

async function createPendingOwnerRegistration(
  user: User,
  displayName: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const result = await postAuth("/api/auth/owner-registration", {
      idToken: await user.getIdToken(true),
      displayName,
    });
    return result.ok
      ? { ok: true }
      : {
          ok: false,
          error:
            (result.data.error as string) ??
            "Your account was created, but owner setup could not be completed.",
        };
  } catch (error) {
    return {
      ok: false,
      error: `Your account was created, but owner setup could not be completed. ${mapClientError(error)}`,
    };
  }
}

async function requestVerificationEmail(
  user: User
): Promise<{ ok: boolean; error?: string }> {
  try {
    const actionCodeSettings = {
      url: new URL("/email-action", window.location.origin).toString(),
      handleCodeInApp: false,
    };
    await sendEmailVerification(user, actionCodeSettings);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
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
    pendingGoogleCredential = null;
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
      const customData = (firebaseError as FirebaseError & {
        customData?: { email?: string };
      }).customData;
      const credential = GoogleAuthProvider.credentialFromError(firebaseError);
      pendingGoogleCredential = credential
        ? { credential, email: customData?.email?.toLowerCase() ?? null }
        : null;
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
 * Owner registration creates a server-tracked pending registration, then
 * requests the initial verification email. It does not create an active role
 * or session until Firebase verifies the address.
 */
export async function registerOwner(
  input: OwnerRegisterInput
): Promise<{
  ok: boolean;
  emailSent?: boolean;
  accountCreated?: boolean;
  uid?: string;
  emailError?: string;
  setupError?: string;
  error?: string;
}> {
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
    pendingOwnerDisplayName = input.displayName;
    try {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.setItem("nlbf_pending_owner_display_name", input.displayName);
      }
    } catch {
      // The server registration record is authoritative; this is only retry state.
    }
    const pending = await createPendingOwnerRegistration(
      credential.user,
      input.displayName
    );
    if (!pending.ok) {
      return {
        ok: true,
        accountCreated: true,
        emailSent: false,
        uid: credential.user.uid,
        setupError: pending.error,
        error: pending.error,
      };
    }
    const email = await requestVerificationEmail(credential.user);
    return {
      ok: true,
      accountCreated: true,
      emailSent: email.ok,
      uid: credential.user.uid,
      emailError: email.error,
      error: email.error,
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
): Promise<{
  ok: boolean;
  hasOwnerProfile?: boolean;
  needsVerification?: boolean;
  error?: string;
}> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const credential = await signInWithEmailAndPassword(getProjectAuth(), email, password);
    const session = await exchangeSession(credential.user);
    if (!session.ok) return session;

    const profile = await checkOwnerProfile();
    if (!profile.ok) return { ok: false, error: profile.error };
    return { ok: true, hasOwnerProfile: profile.exists };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

/** Apply a Firebase verification action code and refresh the browser identity. */
export async function processEmailVerificationAction(
  actionCode?: string
): Promise<{ ok: boolean; email?: string | null; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const auth = getProjectAuth();
    let verifiedEmail: string | null = null;
    if (actionCode) {
      const action = await checkActionCode(auth, actionCode);
      if (action.operation !== ActionCodeOperation.VERIFY_EMAIL) {
        return { ok: false, error: "This link is not an email verification link." };
      }
      verifiedEmail = action.data.email ?? null;
      await applyActionCode(auth, actionCode);
    }

    const user = auth.currentUser;
    if (user) {
      await user.reload();
      if (!actionCode && !user.emailVerified) {
        return {
          ok: false,
          error: "Your email is not verified yet. Open the verification link or request another email.",
        };
      }
      if (actionCode && !user.emailVerified) {
        return {
          ok: false,
          error: "Firebase did not confirm the verified email status. Please retry the link.",
        };
      }
      if (verifiedEmail && user.email?.toLowerCase() !== verifiedEmail.toLowerCase()) {
        return {
          ok: true,
          email: verifiedEmail,
          error: "Email verified. Sign in with the account that owns this address to continue.",
        };
      }
      if (user.emailVerified) {
        verifiedEmail = user.email ?? verifiedEmail;
        await user.getIdToken(true);
        const session = await exchangeSession(user);
        if (!session.ok) {
          return {
            ok: true,
            email: verifiedEmail,
            error: session.error ?? "Email verified, but your session could not be refreshed.",
          };
        }
        const profile = await checkOwnerProfile();
        if (!profile.ok) {
          return {
            ok: true,
            email: verifiedEmail,
            error: profile.error ?? "Email verified, but your session could not be confirmed.",
          };
        }
      }
    }
    return { ok: true, email: verifiedEmail ?? user?.email ?? null };
  } catch (error) {
    return { ok: false, error: mapActionCodeError(error) };
  }
}

/** Provision only a pending owner registration, then verify the session and role. */
export async function completeOwnerVerification(): Promise<{
  ok: boolean;
  signedOut?: boolean;
  error?: string;
}> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  let user: User | null;
  try {
    user = getProjectAuth().currentUser;
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
  if (!user) {
    const profile = await checkOwnerProfile();
    if (profile.ok && profile.exists && profile.emailVerified) return { ok: true };
    return { ok: false, signedOut: true, error: "Sign in to continue." };
  }
  try {
    await user.reload();
    if (!user.emailVerified) {
      return { ok: false, error: "Your email is not verified yet. Open the verification link first." };
    }

    const idToken = await user.getIdToken(true);
    let promotion = await postAuth("/api/auth/owner-profile", { idToken });
    const displayName = getPendingOwnerDisplayName();
    if (!promotion.ok && displayName) {
      const pending = await createPendingOwnerRegistration(user, displayName);
      if (!pending.ok) return { ok: false, error: pending.error };
      promotion = await postAuth("/api/auth/owner-profile", { idToken });
    }
    if (!promotion.ok) {
      return {
        ok: false,
        error: (promotion.data.error as string) ?? "Owner account setup could not be completed.",
      };
    }
    clearPendingOwnerDisplayName();

    const session = await exchangeSession(user);
    if (!session.ok) return { ok: false, error: session.error };
    const profile = await checkOwnerProfile();
    if (!profile.ok) return { ok: false, error: profile.error };
    if (!profile.exists) {
      return { ok: false, error: "This account does not have an active owner profile." };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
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
  if (!profile.ok) return { ok: false, uid: signIn.uid, error: profile.error };
  return { ok: true, hasOwnerProfile: profile.exists, uid: signIn.uid };
}

/** Ask the server whether the signed-in identity has an owner profile. */
export async function checkOwnerProfile(): Promise<{
  ok: boolean;
  exists: boolean;
  emailVerified?: boolean;
  error?: string;
}> {
  try {
    const response = await fetch("/api/auth/owner-profile-check");
    const data = (await response.json().catch(() => ({}))) as {
      exists?: boolean;
      emailVerified?: boolean;
      error?: string;
    };
    if (!response.ok) {
      return {
        ok: false,
        exists: false,
        error: data.error ?? "The server could not confirm your session.",
      };
    }
    return {
      ok: true,
      exists: data.exists === true,
      emailVerified: data.emailVerified === true,
    };
  } catch (error) {
    return {
      ok: false,
      exists: false,
      error: mapClientError(error),
    };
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
    const pending = pendingGoogleCredential;
    if (!pending) {
      return {
        ok: false,
        error: "The Google sign-in attempt expired. Try Google sign-in again without refreshing this page.",
      };
    }
    if (
      pending.email &&
      user.email?.toLowerCase() !== pending.email
    ) {
      return {
        ok: false,
        error: `Sign in with ${pending.email} to prove control of the account before linking Google.`,
      };
    }
    const originalUid = user.uid;
    await linkWithCredential(user, pending.credential);
    if (user.uid !== originalUid) {
      return { ok: false, uidPreserved: false, error: "The Firebase UID changed during linking. Linking was stopped." };
    }
    pendingGoogleCredential = null;
    await user.getIdToken(true);
    const session = await exchangeSession();
    if (!session.ok) return { ok: false, uidPreserved: true, error: session.error };
    const profile = await checkOwnerProfile();
    if (!profile.ok) return { ok: false, uidPreserved: true, error: profile.error };
    if (!profile.exists) {
      return {
        ok: false,
        uidPreserved: true,
        error: "Google was linked, but no trusted owner profile exists for this account.",
      };
    }
    return { ok: true, uidPreserved: true };
  } catch (error) {
    if ((error as { code?: string }).code === "auth/credential-already-in-use") {
      pendingGoogleCredential = null;
    }
    return { ok: false, error: mapClientError(error) };
  }
}

/** Request another verification email using the registered continuation URL. */
export async function resendVerificationEmail(): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  let user: User | null;
  try {
    user = getProjectAuth().currentUser;
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
  if (!user) return { ok: false, error: "Not signed in." };
  const displayName = getPendingOwnerDisplayName();
  if (displayName) {
    const pending = await createPendingOwnerRegistration(user, displayName);
    if (!pending.ok) return pending;
  }
  return requestVerificationEmail(user);
}

/** Owner password reset. Generic success regardless of account existence. */
export async function resetOwnerPassword(email: string): Promise<{
  ok: boolean;
  code?: string;
  error?: string;
}> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    await sendPasswordResetEmail(getProjectAuth(), email);
    return { ok: true };
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    return { ok: false, code, error: passwordResetErrorMessage(code) };
  }
}

export function passwordResetErrorMessage(code: string): string {
  const messages: Record<string, string> = {
    "auth/user-not-found":
      "No account is registered with this email address. Please check your email or create an account.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/too-many-requests": "Too many requests. Please wait a moment and try again.",
    "auth/network-request-failed": "Network problem. Check your connection and try again.",
    "auth/operation-not-allowed": "Password reset is not available yet.",
  };
  return messages[code] ?? "Could not send the reset email. Please try again.";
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
      "This Google account is already linked to a different Firebase account. Accounts cannot be merged automatically. Keep both accounts and contact support for safe recovery.",
    "auth/requires-recent-login": "For security, please sign in again before continuing.",
    "auth/invalid-verification-code": "Invalid verification link.",
    "auth/invalid-api-key": "Authentication is not configured correctly.",
  };
  return messages[code] ?? "Something went wrong. Please try again.";
}

function mapActionCodeError(error: unknown): string {
  const code = (error as { code?: string }).code ?? "";
  const messages: Record<string, string> = {
    "auth/expired-action-code":
      "This verification link has expired. Request a new verification email.",
    "auth/invalid-action-code":
      "This verification link is invalid or has already been used. Request a new one if your email is not verified.",
    "auth/network-request-failed":
      "A network problem prevented verification. Check your connection and try again.",
    "auth/too-many-requests":
      "Too many attempts. Wait a moment before requesting another verification email.",
  };
  return messages[code] ?? mapClientError(error);
}
