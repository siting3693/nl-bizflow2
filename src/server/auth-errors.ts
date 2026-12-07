import "server-only";
import { AuthzError, CsrfError } from "@/server/csrf";
import { FirebaseAdminConfigError } from "@/lib/firebase/admin";
import { FirebaseAuthError } from "firebase-admin/auth";

/**
 * Uniform JSON error responses for auth API routes. Internal Firebase errors,
 * stack traces and configuration details never reach the client.
 */

export function jsonError(message: string, status: number, details?: unknown): Response {
  return Response.json(details === undefined ? { error: message } : { error: message, details }, { status });
}

export function jsonOk(data: Record<string, unknown> = {}): Response {
  return Response.json({ ok: true, ...data });
}

/** Map thrown errors to safe client responses; log diagnostics server-side. */
export function handleAuthError(error: unknown, context: string): Response {
  if (error instanceof CsrfError) {
    return jsonError("Invalid or missing CSRF token.", 403);
  }
  if (error instanceof AuthzError) {
    return jsonError(error.message, error.status);
  }
  if (error instanceof FirebaseAdminConfigError) {
    console.error(`[auth:${context}] server misconfigured:`, error.message);
    return jsonError(
      "The service is not available right now. Please try again later.",
      503
    );
  }
  if (error instanceof FirebaseAuthError) {
    if (
      [
        "auth/argument-error",
        "auth/invalid-id-token",
        "auth/id-token-expired",
        "auth/id-token-revoked",
      ].includes(error.code)
    ) {
      return jsonError(
        "Firebase could not verify this sign-in. Please sign in again.",
        401
      );
    }
    if (error.code === "auth/internal-error") {
      console.error(`[auth:${context}] Firebase Auth unavailable:`, error.code);
      return jsonError(
        "Firebase sign-in is temporarily unavailable. Please try again shortly.",
        503
      );
    }
  }
  console.error(`[auth:${context}] unexpected error`, error);
  return jsonError("Something went wrong. Please try again.", 500);
}

/** Map Firebase client error codes to safe, user-facing messages. */
export function firebaseAuthErrorMessage(code: string): string {
  switch (code) {
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/email-already-in-use":
      return "An account with this email already exists.";
    case "auth/weak-password":
      return "Choose a stronger password (at least 8 characters).";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password.";
    case "auth/user-disabled":
      return "This account has been disabled. Contact support for help.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network problem. Check your connection and try again.";
    case "auth/operation-not-allowed":
      return "This sign-in method is not available yet.";
    case "auth/unauthorized-domain":
      return "This website domain is not authorised for sign-in yet.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Sign-in was cancelled.";
    case "auth/popup-blocked":
      return "Your browser blocked the sign-in window. Allow popups and try again.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using a different sign-in method. Sign in with your original method first, then link Google from your account settings.";
    case "auth/credential-already-in-use":
      return "This Google account is already linked to another account.";
    case "auth/requires-recent-login":
      return "For security, please sign in again before continuing.";
    default:
      return "Sign-in failed. Please try again.";
  }
}
