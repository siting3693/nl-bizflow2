import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: {
    currentUser: null as {
      uid: string;
      email?: string | null;
      getIdToken?: () => Promise<string>;
      reload?: () => Promise<void>;
    } | null,
  },
  getAuth: vi.fn(),
  createUser: vi.fn(),
  signInPassword: vi.fn(),
  signInPopup: vi.fn(),
  sendVerification: vi.fn(),
  sendPasswordReset: vi.fn(),
  applyActionCode: vi.fn(),
  checkActionCode: vi.fn(),
  signOut: vi.fn(),
  linkWithCredential: vi.fn(),
  credentialFromError: vi.fn(),
}));

vi.mock("firebase/auth", () => ({
  createUserWithEmailAndPassword: mocks.createUser,
  signInWithEmailAndPassword: mocks.signInPassword,
  signInWithPopup: mocks.signInPopup,
  sendEmailVerification: mocks.sendVerification,
  sendPasswordResetEmail: mocks.sendPasswordReset,
  applyActionCode: mocks.applyActionCode,
  checkActionCode: mocks.checkActionCode,
  ActionCodeOperation: { VERIFY_EMAIL: "VERIFY_EMAIL" },
  GoogleAuthProvider: class {
    static credentialFromError = mocks.credentialFromError;
  },
  signOut: mocks.signOut,
  linkWithCredential: mocks.linkWithCredential,
}));

vi.mock("@/lib/firebase/client", () => ({
  getProjectAuth: mocks.getAuth,
  isFirebaseClientConfigured: () => true,
}));

import {
  linkGoogleToOwner,
  loginOwner,
  ownerGoogleSignIn,
  processEmailVerificationAction,
  registerOwner,
  resetOwnerPassword,
} from "@/lib/auth/client-actions";

function response(data: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("client authentication actions", () => {
  const owner = {
    uid: "existing-owner-uid",
    email: "owner@example.test",
    emailVerified: true,
    getIdToken: vi.fn(async () => "firebase-id-token"),
    reload: vi.fn(async () => undefined),
  };
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.currentUser = owner;
    mocks.getAuth.mockReturnValue(mocks.auth);
    owner.getIdToken.mockResolvedValue("firebase-id-token");
    owner.reload.mockResolvedValue(undefined);
    mocks.createUser.mockResolvedValue({ user: owner });
    mocks.signInPassword.mockResolvedValue({ user: owner });
    mocks.signInPopup.mockResolvedValue({ user: owner });
    mocks.sendVerification.mockResolvedValue(undefined);
    mocks.sendPasswordReset.mockResolvedValue(undefined);
    mocks.checkActionCode.mockResolvedValue({
      operation: "VERIFY_EMAIL",
      data: { email: owner.email },
    });
    mocks.applyActionCode.mockResolvedValue(undefined);
    mocks.linkWithCredential.mockResolvedValue({ user: owner });
    mocks.credentialFromError.mockReturnValue(null);

    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === "/api/auth/csrf") return response({ csrfToken: "test-csrf" });
      if (path === "/api/auth/session") return response({ ok: true });
      if (path === "/api/auth/owner-registration") return response({ ok: true });
      if (path === "/api/auth/owner-profile-check") {
        return response({ ok: true, exists: true, emailVerified: true });
      }
      return response({ error: `Unexpected request ${path} ${init?.method ?? "GET"}` }, 500);
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", { location: { origin: "http://localhost:3000" } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests the initial verification email after creating a pending registration", async () => {
    const result = await registerOwner({
      email: owner.email,
      password: "correct-horse-battery",
      displayName: "Owner",
    });

    expect(result).toMatchObject({ ok: true, accountCreated: true, emailSent: true });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "/api/auth/csrf",
      "/api/auth/owner-registration",
    ]);
    expect(mocks.sendVerification).toHaveBeenCalledWith(
      owner,
      expect.objectContaining({
        url: "http://localhost:3000/email-action",
        handleCodeInApp: false,
      })
    );
  });

  it("does not report registration failure if email sending fails after account creation", async () => {
    mocks.sendVerification.mockRejectedValueOnce(
      Object.assign(new Error("network"), { code: "auth/network-request-failed" })
    );

    const result = await registerOwner({
      email: owner.email,
      password: "correct-horse-battery",
      displayName: "Owner",
    });

    expect(result.ok).toBe(true);
    expect(result.accountCreated).toBe(true);
    expect(result.emailSent).toBe(false);
    expect(result.error).toContain("Network problem");
  });

  it("does not send verification email until the pending owner registration is recorded", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/auth/csrf") return response({ csrfToken: "test-csrf" });
      if (String(input) === "/api/auth/owner-registration") {
        return response({ error: "Owner setup unavailable." }, 503);
      }
      return response({ error: "Unexpected request" }, 500);
    });

    const result = await registerOwner({
      email: owner.email,
      password: "correct-horse-battery",
      displayName: "Owner",
    });

    expect(result).toMatchObject({
      ok: true,
      accountCreated: true,
      emailSent: false,
      setupError: "Owner setup unavailable.",
    });
    expect(mocks.sendVerification).not.toHaveBeenCalled();
  });

  it("confirms owner session establishment before accepting password login", async () => {
    const result = await loginOwner(owner.email, "correct-horse-battery");

    expect(result).toEqual({ ok: true, hasOwnerProfile: true });
    expect(
      fetchMock.mock.calls.some(([url]) => url === "/api/auth/owner-profile-check")
    ).toBe(true);
  });

  it("rejects login navigation when the server cannot read the session cookie", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/auth/csrf") {
        return response({ csrfToken: "test-csrf" });
      }
      if (String(input) === "/api/auth/session") return response({ ok: true });
      if (String(input) === "/api/auth/owner-profile-check") {
        return response({ error: "Session was not established." }, 401);
      }
      return response({ error: "Unexpected request" }, 500);
    });

    const result = await loginOwner(owner.email, "correct-horse-battery");

    expect(result.ok).toBe(false);
    expect(result.error).toBe("Session was not established.");
  });

  it("checks and applies email verification action codes, then refreshes the session", async () => {
    const result = await processEmailVerificationAction("valid-action-code");

    expect(result).toEqual({ ok: true, email: owner.email });
    expect(mocks.checkActionCode).toHaveBeenCalledWith(
      mocks.auth,
      "valid-action-code"
    );
    expect(mocks.applyActionCode).toHaveBeenCalledWith(
      mocks.auth,
      "valid-action-code"
    );
    expect(owner.reload).toHaveBeenCalled();
    expect(owner.getIdToken).toHaveBeenCalledWith(true);
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/auth/session")).toBe(
      true
    );
  });

  it("reports expired verification action codes", async () => {
    mocks.checkActionCode.mockRejectedValueOnce(
      Object.assign(new Error("expired"), { code: "auth/expired-action-code" })
    );

    const result = await processEmailVerificationAction("expired-action-code");
    expect(result.ok).toBe(false);
    expect(result.error).toContain("expired");
  });

  it("preserves the original UID while linking the pending Google credential", async () => {
    const pendingCredential = { providerId: "google.com", accessToken: "temporary" };
    const conflict = Object.assign(new Error("conflict"), {
      code: "auth/account-exists-with-different-credential",
      customData: { email: owner.email },
    });
    mocks.signInPopup.mockRejectedValueOnce(conflict);
    mocks.credentialFromError.mockReturnValueOnce(pendingCredential);

    const googleResult = await ownerGoogleSignIn();
    expect(googleResult.needsPasswordLink).toBe(true);

    mocks.auth.currentUser = { ...owner, email: "someone-else@example.test" };
    const wrongAccount = await linkGoogleToOwner();
    expect(wrongAccount.ok).toBe(false);
    expect(mocks.linkWithCredential).not.toHaveBeenCalled();
    mocks.auth.currentUser = owner;

    const login = await loginOwner(owner.email, "correct-horse-battery");
    expect(login.ok).toBe(true);
    const linked = await linkGoogleToOwner();

    expect(linked).toEqual({ ok: true, uidPreserved: true });
    expect(mocks.linkWithCredential).toHaveBeenCalledWith(owner, pendingCredential);
    expect(mocks.createUser).not.toHaveBeenCalled();
    expect(owner.uid).toBe("existing-owner-uid");
  });

  it("preserves generic success when Firebase masks an unknown reset email", async () => {
    const result = await resetOwnerPassword("unregistered@example.test");
    expect(result).toEqual({ ok: true });
  });

  it("surfaces user-not-found and rate-limit reset errors when Firebase exposes them", async () => {
    mocks.sendPasswordReset.mockRejectedValueOnce(
      Object.assign(new Error("missing"), { code: "auth/user-not-found" })
    );
    const missing = await resetOwnerPassword("missing@example.test");
    expect(missing.code).toBe("auth/user-not-found");
    expect(missing.error).toContain("No account is registered");

    mocks.sendPasswordReset.mockRejectedValueOnce(
      Object.assign(new Error("limited"), { code: "auth/too-many-requests" })
    );
    const limited = await resetOwnerPassword("owner@example.test");
    expect(limited.error).toContain("Too many requests");
  });
});
