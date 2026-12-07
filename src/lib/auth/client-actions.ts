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
  ActionCodeOperation,
  applyActionCode,
  checkActionCode,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  sendEmailVerification,
  GoogleAuthProvider,
  signOut,
  linkWithCredential,
  linkWithPopup,
  updateProfile,
  type Auth,
  type AuthCredential,
  type UserCredential,
} from "firebase/auth";
import { FirebaseError } from "firebase/app";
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
  if (!response.ok) throw new Error("Could not establish a secure request token.");
  const data = (await response.json()) as { csrfToken?: string };
  if (!data.csrfToken) {
    throw new Error("Could not establish a secure request token.");
  }
  return data.csrfToken;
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
async function exchangeSession(redirectTo?: string): Promise<{
  ok: boolean;
  needsVerification?: boolean;
  redirectTo?: string;
  error?: string;
}> {
  const auth = await getProjectAuth();
  const user = auth.currentUser;
  if (!user) return { ok: false, error: "Sign-in did not complete." };
  const idToken = await user.getIdToken();
  const result = await postAuth("/api/auth/session", { idToken, redirectTo });
  if (!result.ok) {
    if (result.data.code === "EMAIL_VERIFICATION_REQUIRED") {
      return { ok: false, needsVerification: true, error: result.data.error as string };
    }
    return { ok: false, error: (result.data.error as string) ?? "Sign-in failed." };
  }
  return {
    ok: true,
    redirectTo:
      typeof result.data.redirectTo === "string" ? result.data.redirectTo : undefined,
  };
}

function verificationActionSettings() {
  return {
    url: new URL("/email-action", window.location.origin).toString(),
    handleCodeInApp: false,
  };
}

/* ── Google Sign-In (customers AND owners — same global identity) ── */

export interface GoogleSignInResult {
  ok: boolean;
  /** Set when Google sign-in succeeded but the caller must handle next steps. */
  uid?: string;
  email?: string | null;
  isNewUser?: boolean;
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
    const auth: Auth = await getProjectAuth();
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
 * reuses the existing global one), sends email verification, creates the
 * trusted owner profile server-side, then exchanges the session. If the
 * email is unverified at exchange time, the caller is told to show the
 * verification-required state instead of a session.
 */
export async function registerOwner(
  input: OwnerRegisterInput
): Promise<{
  ok: boolean;
  needsVerification?: boolean;
  accountCreated?: boolean;
  pendingCreated?: boolean;
  verificationEmailSent?: boolean;
  uid?: string;
  error?: string;
}> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  let createdUser: UserCredential["user"] | null = null;
  let pendingCreated = false;
  try {
    const auth = await getProjectAuth();
    const credential = await createUserWithEmailAndPassword(
      auth,
      input.email,
      input.password
    );
    createdUser = credential.user;
    await updateProfile(credential.user, { displayName: input.displayName });

    const pending = await postAuth("/api/auth/owner-registration", {
      idToken: await credential.user.getIdToken(),
      displayName: input.displayName,
    });
    if (!pending.ok) {
      return {
        ok: false,
        accountCreated: true,
        uid: credential.user.uid,
        error:
          (pending.data.error as string) ??
          "Your account was created, but owner setup could not be completed.",
      };
    }
    pendingCreated = true;

    await sendEmailVerification(credential.user, verificationActionSettings());
    return {
      ok: true,
      needsVerification: true,
      accountCreated: true,
      pendingCreated: true,
      verificationEmailSent: true,
      uid: credential.user.uid,
    };
  } catch (error) {
    return {
      ok: false,
      accountCreated: createdUser !== null,
      pendingCreated,
      needsVerification: pendingCreated,
      uid: createdUser?.uid,
      error: !createdUser
        ? mapClientError(error)
        : pendingCreated
          ? `Your account and owner registration were created, but the verification email could not be sent. ${mapClientError(error)}`
          : `Your account was created, but owner setup could not be completed. ${mapClientError(error)}`,
    };
  }
}

/**
 * Owner login with email/password. Sign-in itself does not require email
 * verification; the server still requires an active owner profile.
 */
export async function loginOwner(
  email: string,
  password: string,
  redirectTo = "/owner"
): Promise<{
  ok: boolean;
  needsVerification?: boolean;
  redirectTo?: string;
  error?: string;
}> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const auth = await getProjectAuth();
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const session = await exchangeSession(redirectTo);
    if (!session.ok) {
      return {
        ok: false,
        needsVerification: session.needsVerification,
        error: `Your password was accepted, but a secure session could not be established. ${session.error ?? "Please try again."}`,
      };
    }

    let profile = await checkOwnerProfile();
    if (!profile.ok) {
      return {
        ok: false,
        error: `Your password was accepted, but the server could not verify your owner profile. ${profile.error ?? "Please try again."}`,
      };
    }
    if (!profile.exists) {
      const promotion = await postAuth("/api/auth/owner-profile", {
        idToken: await credential.user.getIdToken(true),
      });
      if (!promotion.ok) {
        return {
          ok: false,
          error:
            "This account does not have an active owner profile. If you just verified a new registration, retry sign-in; otherwise contact support.",
        };
      }
      profile = await checkOwnerProfile();
    }
    if (!profile.ok || !profile.exists) {
      return {
        ok: false,
        error:
          profile.error ??
          "Your password was accepted, but this account does not have an active owner profile.",
      };
    }
    return { ok: true, redirectTo: session.redirectTo ?? redirectTo };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

/** Apply an email action code, promote a pending registration, and sync its session. */
export async function processEmailVerificationAction(
  actionCode?: string
): Promise<{ ok: boolean; email?: string | null; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  if (!actionCode) {
    return { ok: false, error: "This verification link is incomplete or invalid." };
  }
  try {
    const auth = await getProjectAuth();
    const action = await checkActionCode(auth, actionCode);
    if (action.operation !== ActionCodeOperation.VERIFY_EMAIL) {
      return { ok: false, error: "This link is not an email verification link." };
    }
    const verifiedEmail = action.data.email ?? null;
    await applyActionCode(auth, actionCode);

    const user = auth.currentUser;
    if (user) {
      await user.reload();
      if (!user.emailVerified) {
        return {
          ok: false,
          error: "Firebase did not confirm that this email address is verified.",
        };
      }
      const promotion = await postAuth("/api/auth/owner-profile", {
        idToken: await user.getIdToken(true),
      });
      if (!promotion.ok) {
        return {
          ok: false,
          error:
            (promotion.data.error as string) ??
            "Email verified, but owner setup could not be completed.",
        };
      }
      const session = await exchangeSession();
      if (!session.ok) {
        return {
          ok: false,
          error:
            session.error ??
            "Email verified, but your secure session could not be established.",
        };
      }
      const profile = await checkOwnerProfile();
      if (!profile.ok || !profile.exists || !profile.emailVerified) {
        return {
          ok: false,
          error:
            profile.error ??
            "Email verified, but the server could not confirm owner access.",
        };
      }
    }
    return { ok: true, email: verifiedEmail ?? user?.email ?? null };
  } catch (error) {
    return { ok: false, error: mapActionCodeError(error) };
  }
}

/** Verify the current Firebase user and server-side owner role before continuing. */
export async function completeOwnerVerification(): Promise<{
  ok: boolean;
  signedOut?: boolean;
  error?: string;
}> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  const auth = await getProjectAuth();
  const user = auth.currentUser;
  if (!user) {
    const profile = await checkOwnerProfile();
    if (profile.ok && profile.exists && profile.emailVerified) return { ok: true };
    if (profile.status === 401) {
      return { ok: false, signedOut: true, error: "Sign in to continue." };
    }
    return {
      ok: false,
      error: profile.error ?? "Could not confirm your server session.",
    };
  }
  try {
    await user.reload();
    if (!user.emailVerified) {
      return {
        ok: false,
        error: "Your email is not verified yet. Open the verification link first.",
      };
    }
    const promotion = await postAuth("/api/auth/owner-profile", {
      idToken: await user.getIdToken(true),
    });
    if (!promotion.ok) {
      return {
        ok: false,
        error:
          (promotion.data.error as string) ??
          "No authorized owner profile exists for this account.",
      };
    }
    const session = await exchangeSession();
    if (!session.ok) {
      return { ok: false, error: session.error ?? "Could not establish your session." };
    }
    const profile = await checkOwnerProfile();
    if (!profile.ok || !profile.exists || !profile.emailVerified) {
      return {
        ok: false,
        error: profile.error ?? "The server could not confirm owner access.",
      };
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
  requiresPasswordLink?: boolean;
  pendingCredential?: AuthCredential;
  uid?: string;
  error?: string;
}> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const credential = await signInWithPopup(
      await getProjectAuth(),
      new GoogleAuthProvider()
    );
    const session = await exchangeSession();
    if (!session.ok) {
      return { ok: false, uid: credential.user.uid, error: session.error };
    }
    const profile = await checkOwnerProfile();
    if (!profile.ok) {
      return { ok: false, uid: credential.user.uid, error: profile.error };
    }
    return {
      ok: true,
      hasOwnerProfile: profile.exists,
      uid: credential.user.uid,
    };
  } catch (error) {
    const code = error instanceof FirebaseError ? error.code : "";
    const pendingCredential =
      error instanceof FirebaseError
        ? GoogleAuthProvider.credentialFromError(error)
        : null;
    if (
      code === "auth/account-exists-with-different-credential" &&
      pendingCredential
    ) {
      return {
        ok: false,
        requiresPasswordLink: true,
        pendingCredential,
        error:
          "This email already has an account. Sign in with its existing email and password to securely link Google.",
      };
    }
    return { ok: false, error: mapClientError(error) };
  }
}

/** Ask the server whether the signed-in identity has an owner profile. */
export async function checkOwnerProfile(): Promise<{
  ok: boolean;
  exists: boolean;
  emailVerified?: boolean;
  status?: number;
  error?: string;
}> {
  try {
    const response = await fetch("/api/auth/owner-profile-check");
    const data = (await response.json()) as {
      exists?: boolean;
      emailVerified?: boolean;
      error?: string;
    };
    if (!response.ok) {
      return {
        ok: false,
        exists: false,
        status: response.status,
        error: data.error ?? "Could not verify the server session.",
      };
    }
    return {
      ok: true,
      exists: data.exists === true,
      emailVerified: data.emailVerified === true,
      status: response.status,
    };
  } catch {
    return {
      ok: false,
      exists: false,
      status: 0,
      error: "Network problem. Could not verify your owner profile.",
    };
  }
}

/** Authenticate the existing owner, then link Google without changing its UID. */
export async function linkGoogleAccountToAuthenticatedOwner(
  email: string,
  password: string,
  pendingCredential: AuthCredential | null,
  googleUid?: string
): Promise<{ ok: boolean; uid?: string; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const auth = await getProjectAuth();
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const user = credential.user;
    const session = await exchangeSession();
    if (!session.ok) {
      return {
        ok: false,
        error: session.error ?? "Could not establish your secure session.",
      };
    }
    const profile = await checkOwnerProfile();
    if (!profile.ok || !profile.exists) {
      return {
        ok: false,
        uid: user.uid,
        error:
          profile.error ??
          "This email and password do not have an authorized owner profile.",
      };
    }

    const ownerUid = user.uid;
    if (googleUid && googleUid !== ownerUid) {
      return {
        ok: false,
        uid: ownerUid,
        error: `These sign-in methods currently resolve to different Firebase users. No accounts were merged or changed. Google UID: ${googleUid}; owner UID: ${ownerUid}. Contact support to review both identities safely.`,
      };
    }
    if (
      googleUid === ownerUid &&
      !user.providerData.some((providerData) => providerData.providerId === "google.com")
    ) {
      return {
        ok: false,
        uid: ownerUid,
        error:
          "The Google and owner credentials did not confirm a linkable provider on the same Firebase user. No account changes were made.",
      };
    }
    if (googleUid === ownerUid) {
      return { ok: true, uid: ownerUid };
    }

    const provider = new GoogleAuthProvider();
    const linked = pendingCredential
      ? await linkWithCredential(user, pendingCredential)
      : await linkWithPopup(user, provider);
    if (linked.user.uid !== ownerUid) {
      return {
        ok: false,
        uid: ownerUid,
        error: "Google linking did not preserve the owner account UID.",
      };
    }
    await linked.user.getIdToken(true);
    const linkedSession = await exchangeSession();
    if (!linkedSession.ok) {
      return {
        ok: false,
        uid: ownerUid,
        error: linkedSession.error ?? "Could not refresh the secure session.",
      };
    }
    const confirmedProfile = await checkOwnerProfile();
    if (!confirmedProfile.ok || !confirmedProfile.exists) {
      return {
        ok: false,
        uid: ownerUid,
        error:
          confirmedProfile.error ??
          "The server could not confirm the linked owner profile.",
      };
    }
    return { ok: true, uid: ownerUid };
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "auth/credential-already-in-use") {
      const currentUid = (await getProjectAuth()).currentUser?.uid;
      return {
        ok: false,
        uid: currentUid,
        error: googleUid
          ? `This Google account is already attached to another Firebase user. No accounts were merged or changed. Google UID: ${googleUid}; owner UID: ${currentUid ?? "unavailable"}. Contact support to review both identities safely.`
          : "This Google account is already attached to another Firebase user. No accounts were merged or changed. Contact support to review the identities safely.",
      };
    }
    return { ok: false, error: mapClientError(error) };
  }
}

/** Resend the verification email (rate-limited client-side by disabling). */
export async function resendVerificationEmail(): Promise<{ ok: boolean; error?: string }> {
  const user = (await getProjectAuth()).currentUser;
  if (!user) return { ok: false, error: "Not signed in." };
  try {
    await sendEmailVerification(user, verificationActionSettings());
    return { ok: true };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

/**
 * Owner password reset. Firebase email-enumeration protection may mask an
 * unknown address as success; only report it when Firebase explicitly says so.
 */
export async function resetOwnerPassword(email: string): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    await sendPasswordResetEmail(await getProjectAuth(), email);
    return { ok: true };
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "auth/user-not-found") {
      return {
        ok: false,
        error:
          "No account is registered with this email address. Please check your email or create an account.",
      };
    }
    if (code === "auth/network-request-failed") {
      return { ok: false, error: "Network problem. Check your connection and try again." };
    }
    if (code === "auth/operation-not-allowed") {
      return { ok: false, error: "Password reset is not available yet." };
    }
    return {
      ok: false,
      error: "Could not send the reset email. Please try again.",
    };
  }
}

function mapActionCodeError(error: unknown): string {
  const code = (error as { code?: string }).code ?? "";
  const messages: Record<string, string> = {
    "auth/expired-action-code":
      "This verification link has expired. Request a new verification email.",
    "auth/invalid-action-code":
      "This verification link is invalid or has already been used. Request a new verification email if needed.",
    "auth/user-disabled": "This account has been disabled. Contact support for help.",
    "auth/user-not-found": "This account could not be found. Sign in or register again.",
    "auth/network-request-failed":
      "Network problem. Check your connection and try again.",
  };
  return messages[code] ?? mapClientError(error);
}

/** Logout: clears the session cookie and revokes the Firebase session. */
export async function logout(): Promise<void> {
  try {
    await signOut(await getProjectAuth());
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
    "auth/invalid-login-credentials": "Incorrect email or password.",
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
    "auth/internal-error": "Firebase sign-in is temporarily unavailable. Please try again shortly.",
  };
  return messages[code] ?? "Something went wrong. Please try again.";
}
