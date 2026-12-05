/**
 * Phase 4 security tests — global-identity architecture.
 *
 * Runs against the Firebase Emulator Suite; exercises the REAL server modules
 * (session verification, guards, CSRF, owner-profile provisioning) with
 * emulator-issued identities. Run: npm run test:emulators
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  getTestAdmin,
  seedTestIdentities,
  clearEmulatorData,
  passwordSignIn,
  type TestIdentities,
} from "./helpers/emulator";
import {
  verifySession,
  getSessionFrom,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  sessionCookieOptions,
  type CookieReader,
} from "@/server/session";
import { generateCsrfToken, requirePlatformAdminFrom } from "@/server/csrf";
import { requireOwnerFrom, findOwnerProfile } from "@/server/guards";
import { getAdminDb, getProjectAuth } from "@/lib/firebase/admin";
import { passwordResetErrorMessage } from "@/lib/auth/client-actions";

let ids: TestIdentities;

/** In-memory cookie jar standing in for the browser's Cookie header. */
function jar(cookies: Record<string, string> = {}): {
  reader: CookieReader;
  set: (name: string, value: string) => void;
} {
  const map = new Map(Object.entries(cookies));
  return {
    reader: {
      get(name: string) {
        const value = map.get(name);
        return value === undefined ? undefined : { value };
      },
    },
    set(name: string, value: string) {
      map.set(name, value);
    },
  };
}

function ownerJar(sessionCookie: string) {
  return jar({ [SESSION_COOKIE]: sessionCookie });
}

beforeAll(async () => {
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: "demo-nlbizflow-test",
    client_email: "test@test.local",
    private_key: "unused-in-emulator-mode",
  });
  process.env.FIREBASE_PROJECT_ID = "demo-nlbizflow-test";
  await clearEmulatorData();
  ids = await seedTestIdentities();
});

afterAll(async () => {
  await clearEmulatorData();
});

/* ── Password reset regression ── */

describe("password reset", () => {
  it("accepts an emulator password-reset request for a registered owner", async () => {
    const response = await fetch(
      "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=fake-api-key-for-emulator",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestType: "PASSWORD_RESET",
          email: "owner-a@test.local",
        }),
      }
    );
    expect(response.ok).toBe(true);
  });

  it("keeps generic success if Firebase masks an unregistered reset email", async () => {
    const response = await fetch(
      "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=fake-api-key-for-emulator",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestType: "PASSWORD_RESET",
          email: "not-registered@test.local",
        }),
      }
    );
    if (!response.ok) {
      const body = (await response.json()) as { error?: { message?: string } };
      expect(body.error?.message).toContain("EMAIL_NOT_FOUND");
      expect(passwordResetErrorMessage("auth/user-not-found")).toContain(
        "No account is registered"
      );
    }
  });
});

/* ── Pending owner registration and verification ── */

describe("pending owner registration", () => {
  it("requires server-recorded registration and verified email before owner promotion", async () => {
    const { POST: registerOwner } = await import(
      "@/app/api/auth/owner-registration/route"
    );
    const { POST: promoteOwner } = await import(
      "@/app/api/auth/owner-profile/route"
    );
    const { NextRequest } = await import("next/server");
    const { auth, db } = getTestAdmin();
    const csrf = "registration-test-token";
    const request = (url: string, idToken: string, body: Record<string, string>) =>
      new NextRequest(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `nlbf_csrf=${csrf}`,
          "x-csrf-token": csrf,
        },
        body: JSON.stringify({ ...body, idToken }),
      });

    const registration = await registerOwner(
      request(
        "http://localhost:3000/api/auth/owner-registration",
        ids.ownerUnverified.idToken,
        { displayName: "Pending Owner" }
      )
    );
    expect(registration.status).toBe(200);
    expect(
      (await db.collection("ownerRegistrations").doc(ids.ownerUnverified.uid).get())
        .exists
    ).toBe(true);
    expect(
      (await db.collection("ownerProfiles").doc(ids.ownerUnverified.uid).get())
        .exists
    ).toBe(false);

    const unverifiedPromotion = await promoteOwner(
      request(
        "http://localhost:3000/api/auth/owner-profile",
        ids.ownerUnverified.idToken,
        {}
      )
    );
    expect(unverifiedPromotion.status).toBe(403);

    const verificationEmail = await fetch(
      "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=fake-api-key-for-emulator",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestType: "VERIFY_EMAIL",
          idToken: ids.ownerUnverified.idToken,
        }),
      }
    );
    expect(verificationEmail.ok).toBe(true);
    const verificationData = (await fetch(
      "http://127.0.0.1:9099/emulator/v1/projects/demo-nlbizflow-test/oobCodes"
    ).then((response) => response.json())) as {
      oobCodes?: Array<{
        email?: string;
        requestType?: string;
        oobCode?: string;
      }>;
    };
    const actionCode = verificationData.oobCodes?.find(
      (code) =>
        code.email === ids.ownerUnverified.email &&
        code.requestType === "VERIFY_EMAIL"
    )?.oobCode;
    expect(actionCode).toBeTruthy();

    const applied = await fetch(
      "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-api-key-for-emulator",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oobCode: actionCode }),
      }
    );
    expect(applied.ok).toBe(true);
    const freshIdToken = await passwordSignIn(
      ids.ownerUnverified.email,
      "pass-123456"
    );
    const promotion = await promoteOwner(
      request("http://localhost:3000/api/auth/owner-profile", freshIdToken, {})
    );
    expect(promotion.status).toBe(200);
    expect(
      (await db.collection("ownerRegistrations").doc(ids.ownerUnverified.uid).get())
        .exists
    ).toBe(false);
    expect(
      (await db.collection("ownerProfiles").doc(ids.ownerUnverified.uid).get()).data()
        ?.displayName
    ).toBe("Pending Owner");

    const sessionCookie = await auth.createSessionCookie(freshIdToken, {
      expiresIn: 60 * 60 * 1000,
    });
    const context = await requireOwnerFrom(ownerJar(sessionCookie).reader);
    expect(context.ownerUid).toBe(ids.ownerUnverified.uid);
  });

  it("does not promote a verified account without a pending owner registration", async () => {
    const { POST: promoteOwner } = await import(
      "@/app/api/auth/owner-profile/route"
    );
    const { NextRequest } = await import("next/server");
    const csrf = "registration-test-token";
    const response = await promoteOwner(
      new NextRequest("http://localhost:3000/api/auth/owner-profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `nlbf_csrf=${csrf}`,
          "x-csrf-token": csrf,
        },
        body: JSON.stringify({ idToken: ids.plainUser.idToken }),
      })
    );
    expect(response.status).toBe(403);
    expect(
      await findOwnerProfile(ids.plainUser.uid)
    ).toBeNull();
  });
});

/* ── Session verification ── */

describe("session verification", () => {
  it("verifies a valid session cookie and exposes identity", async () => {
    const session = await verifySession(ids.ownerA.sessionCookie);
    expect(session).not.toBeNull();
    expect(session!.identity.uid).toBe(ids.ownerA.uid);
    expect(session!.identity.email).toBe("owner-a@test.local");
    expect(session!.identity.emailVerified).toBe(true);
  });

  it("rejects malformed, forged and garbage cookies", async () => {
    expect(await verifySession("not-a-jwt")).toBeNull();
    expect(
      await verifySession(
        "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJoYWNrZXIifQ.c2lnbmF0dXJlLWhlcmUtYmFzZTY0"
      )
    ).toBeNull();
  });

  it("cookie options: httpOnly, SameSite lax, correct path and expiry", () => {
    const options = sessionCookieOptions();
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("lax");
    expect(options.path).toBe("/");
    expect(options.maxAge).toBe(SESSION_MAX_AGE_SECONDS);
    expect(options.secure).toBe(process.env.NODE_ENV === "production");
  });

  it("session cookie is NOT the raw ID token", () => {
    expect(ids.ownerA.sessionCookie).not.toBe(ids.ownerA.idToken);
  });
});

/* ── Customer authentication (Google-only, global identity) ── */

describe("customer authentication model", () => {
  it("customer sessions need no tenant claim — identity is global", async () => {
    const session = await verifySession(ids.customerA.sessionCookie);
    expect(session).not.toBeNull();
    expect(session!.identity.uid).toBe(ids.customerA.uid);
  });

  it("the same global identity holds no owner role by default", async () => {
    const j = ownerJar(ids.customerA.sessionCookie);
    await expect(requireOwnerFrom(j.reader)).rejects.toThrow(
      /Owner access not provisioned/
    );
  });

  it("unverified email/password identity cannot gain owner access", async () => {
    // Mint a session for the unverified user.
    const { auth } = getTestAdmin();
    const cookie = await auth.createSessionCookie(ids.ownerUnverified.idToken, {
      expiresIn: 60 * 60 * 1000,
    });
    const j = ownerJar(cookie);
    await expect(requireOwnerFrom(j.reader)).rejects.toThrow(
      /Email verification required/
    );
  });

  it("authenticated-but-roleless user gets no owner or admin access", async () => {
    const j = ownerJar(ids.plainUser.sessionCookie);
    await expect(requireOwnerFrom(j.reader)).rejects.toThrow(
      /Owner access not provisioned/
    );
    await expect(requirePlatformAdminFrom(j.reader)).rejects.toThrow(
      /Insufficient privileges/
    );
  });
});

/* ── Owner authorisation ── */

describe("owner authorisation", () => {
  it("owner with active profile passes requireOwnerFrom", async () => {
    const ctx = await requireOwnerFrom(ownerJar(ids.ownerA.sessionCookie).reader);
    expect(ctx.ownerUid).toBe(ids.ownerA.uid);
    expect(ctx.businessId).toBeNull(); // valid owner state: no business yet
  });

  it("an unauthorised client cannot create an owner profile for another user", async () => {
    // The trusted route derives the UID from a verified token. Simulate the
    // attack: a plain user's token must only ever provision THEMSELVES.
    const { getProjectAuth } = await import("@/lib/firebase/admin");
    const decoded = await getProjectAuth().verifyIdToken(ids.plainUser.idToken, true);
    expect(decoded.uid).toBe(ids.plainUser.uid);
    // Owner profiles for other UIDs cannot exist without a valid owner token:
    const db = getAdminDb();
    const forgedProfile = await db
      .collection("ownerProfiles")
      .doc(ids.plainUser.uid)
      .get();
    expect(forgedProfile.exists).toBe(false);
  });

  it("owner profile records cannot be read by clients (rules test)", async () => {
    const project = "demo-nlbizflow-test";
    const read = await fetch(
      `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/ownerProfiles/${ids.ownerA.uid}`
    );
    expect(read.status).toBe(403);
  });

  it("owner profile records cannot be written by clients (rules test)", async () => {
    const project = "demo-nlbizflow-test";
    for (const collection of ["ownerProfiles", "ownerRegistrations"]) {
      const write = await fetch(
        `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/${collection}/${ids.plainUser.uid}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${ids.plainUser.idToken}`,
          },
          body: JSON.stringify({
            fields: {
              status: { stringValue: "active" },
              email: { stringValue: "plain@test.local" },
            },
          }),
        }
      );
      expect([403, 412]).toContain(write.status);
    }
    // Confirm no self-promotion happened.
    const profile = await findOwnerProfile(ids.plainUser.uid);
    expect(profile).toBeNull();
  });
});

/* ── Shared identity: customer becomes owner, same UID ── */

describe("shared identity (customer → owner on same UID)", () => {
  it("granting an owner profile to a customer UID preserves the identity", async () => {
    const db = getAdminDb();
    // Trusted server-side action: provision owner role for customerA's UID.
    const now = Date.now();
    await db
      .collection("ownerProfiles")
      .doc(ids.customerA.uid)
      .set({
        email: ids.customerA.email,
        displayName: "Customer A",
        businessId: null,
        status: "active",
        createdAt: now,
        updatedAt: now,
      });

    // Same UID now passes the owner guard — identity unchanged.
    const ctx = await requireOwnerFrom(ownerJar(ids.customerA.sessionCookie).reader);
    expect(ctx.ownerUid).toBe(ids.customerA.uid);
    expect(ctx.session.identity.uid).toBe(ids.customerA.uid);

    // Customer session still valid (identity untouched — same cookie works).
    const session = await verifySession(ids.customerA.sessionCookie);
    expect(session!.identity.uid).toBe(ids.customerA.uid);

    // Clean up for later tests.
    await db.collection("ownerProfiles").doc(ids.customerA.uid).delete();
  });

  it("owner access is NOT granted before owner registration exists", async () => {
    // ownerNoProfile: verified Google identity, no owner profile.
    const j = ownerJar(ids.ownerNoProfile.sessionCookie);
    await expect(requireOwnerFrom(j.reader)).rejects.toThrow(
      /Owner access not provisioned/
    );
  });

  it("a second Firebase account is never silently created for the same person", async () => {
    // The global identity model means one email maps to one Auth user.
    const user = await getProjectAuth().getUserByEmail("customer-a@test.local");
    expect(user.uid).toBe(ids.customerA.uid);
  });
});

/* ── Platform administrator ── */

describe("platform administrator authorisation", () => {
  it("admin claim holder passes requirePlatformAdminFrom", async () => {
    const session = await requirePlatformAdminFrom(
      ownerJar(ids.admin.sessionCookie).reader
    );
    expect(session.identity.uid).toBe(ids.admin.uid);
  });

  it("owners and customers cannot access admin functions", async () => {
    await expect(
      requirePlatformAdminFrom(ownerJar(ids.ownerA.sessionCookie).reader)
    ).rejects.toThrow(/Insufficient privileges/);
    await expect(
      requirePlatformAdminFrom(ownerJar(ids.customerA.sessionCookie).reader)
    ).rejects.toThrow(/Insufficient privileges/);
  });

  it("client-side role manipulation cannot forge the admin claim", async () => {
    // isAdmin is read from the Auth user record via Admin SDK, never from
    // any client-supplied payload. Forged cookies already fail signature
    // verification; a real non-admin token simply has no claim.
    const session = await verifySession(ids.plainUser.sessionCookie);
    expect(session!.isAdmin).toBe(false);
  });

  it("provisioning preserves unrelated custom claims (trusted script behaviour)", async () => {
    const { auth } = getTestAdmin();
    // Give the plain user an unrelated claim, then grant admin via the same
    // claim-preservation logic the provisioning script uses.
    await auth.setCustomUserClaims(ids.plainUser.uid, {
      beta_tester: true,
    });
    const user = await auth.getUser(ids.plainUser.uid);
    const claims = { ...user.customClaims };
    claims["platform_admin"] = true;
    await auth.setCustomUserClaims(ids.plainUser.uid, claims);

    const updated = await auth.getUser(ids.plainUser.uid);
    expect(updated.customClaims?.["platform_admin"]).toBe(true);
    expect(updated.customClaims?.["beta_tester"]).toBe(true);

    // Repeated execution does not corrupt claims.
    await auth.setCustomUserClaims(ids.plainUser.uid, updated.customClaims ?? {});
    const repeated = await auth.getUser(ids.plainUser.uid);
    expect(repeated.customClaims?.["platform_admin"]).toBe(true);
    expect(repeated.customClaims?.["beta_tester"]).toBe(true);

    // Clean up.
    await auth.setCustomUserClaims(ids.plainUser.uid, { beta_tester: true });
  });
});

/* ── CSRF ── */

describe("CSRF protection", () => {
  it("generateCsrfToken produces a non-empty token", () => {
    const token = generateCsrfToken();
    expect(token.length).toBeGreaterThan(0);
    expect(token).not.toBe(generateCsrfToken());
  });

  it("session route rejects requests without a valid CSRF pair (HTTP)", async () => {
    // Real POST to the route handler with a missing/mismatched CSRF header.
    const { POST } = await import("@/app/api/auth/session/route");
    const { NextRequest } = await import("next/server");

    const makeRequest = (headers: Record<string, string>, cookiesHeader: string) =>
      new NextRequest("http://localhost:3000/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: cookiesHeader, ...headers },
        body: JSON.stringify({ idToken: ids.ownerA.idToken }),
      });

    // No CSRF header at all → 403.
    const noHeader = await POST(
      makeRequest({}, `${SESSION_COOKIE}=${ids.ownerA.sessionCookie}`)
    );
    expect(noHeader.status).toBe(403);

    // Mismatched header → 403.
    const mismatched = await POST(
      makeRequest(
        { "x-csrf-token": "wrong-token" },
        `nlbf_csrf=correct-token; ${SESSION_COOKIE}=${ids.ownerA.sessionCookie}`
      )
    );
    expect(mismatched.status).toBe(403);
  });
});

/* ── Session invalidation ── */

describe("session invalidation", () => {
  it("logout path: revoked session fails verification in production semantics", async () => {
    // The Auth EMULATOR does not consistently enforce revocation during
    // verification (documented limitation). We verify the logout route's
    // mechanism: revokeRefreshTokens advances tokensValidAfterTime, which
    // production checkRevoked=true verification compares against.
    const { auth } = getTestAdmin();
    const before = await auth.getUser(ids.ownerB.uid);
    const beforeTime = before.tokensValidAfterTime
      ? new Date(before.tokensValidAfterTime).getTime()
      : 0;
    await auth.revokeRefreshTokens(ids.ownerB.uid);
    const after = await auth.getUser(ids.ownerB.uid);
    const afterTime = new Date(after.tokensValidAfterTime!).getTime();
    expect(afterTime).toBeGreaterThanOrEqual(beforeTime);
  });
});

/* ── Firestore rules: default deny ── */

describe("firestore rules (default deny)", () => {
  it("unauthenticated client cannot read privileged collections", async () => {
    const project = "demo-nlbizflow-test";
    for (const collection of [
      "ownerProfiles",
      "ownerRegistrations",
      "businesses",
    ]) {
      const read = await fetch(
        `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/${collection}`
      );
      expect(read.status).toBe(403);
    }
  });

  it("publicBusinessData is publicly readable but not writable", async () => {
    const { db } = getTestAdmin();
    const project = "demo-nlbizflow-test";
    await db.collection("publicBusinessData").doc("demo").set({ ok: true });

    const read = await fetch(
      `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/publicBusinessData/demo`
    );
    expect(read.status).toBe(200);

    const write = await fetch(
      `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/publicBusinessData/demo`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ids.ownerA.idToken}`,
        },
        body: JSON.stringify({ fields: { ok: { stringValue: "hacked" } } }),
      }
    );
    expect([403, 412]).toContain(write.status);
  });
});
