/**
 * Phase 8 HTTP security tests — services API routes.
 *
 * Exercises the REAL Next.js route handlers (GET/POST of the services
 * collection route) with emulator-issued session cookies, verifying:
 *   - CSRF rejection on POST without/with mismatched tokens
 *   - unauthenticated rejection (no session cookie)
 *   - non-owner rejection (customer session)
 *   - cross-business isolation over HTTP (owner B → owner A's business)
 *   - invalid business/service IDs and bodies
 *   - invalid form configurations rejected with 400
 *
 * Run: npm run test:emulators
 */

import { NextRequest } from "next/server";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import {
  seedTestIdentities,
  clearEmulatorData,
  passwordSignIn,
  type TestIdentities,
} from "./helpers/emulator";
import { SESSION_COOKIE, CSRF_COOKIE } from "@/server/session";
import { generateCsrfToken } from "@/server/csrf";
import { createBusiness } from "@/server/business";
import { createService } from "@/server/services";

// The route handlers call next/headers `cookies()` for session verification.
// In tests there is no request scope, so back it with a controllable store
// that each request below populates via its Cookie header.
const cookieStore = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get(name: string) {
      const value = cookieStore.get(name);
      return value === undefined ? undefined : { value };
    },
  }),
}));

// The route handlers are plain functions taking (NextRequest, ctx) — invoke
// them directly with a Request + awaitable params, exactly as Next would.
import { GET as servicesGET, POST as servicesPOST } from "@/app/api/owner/businesses/[businessId]/services/route";
import { GET as serviceGET } from "@/app/api/owner/businesses/[businessId]/services/[serviceId]/route";

let ids: TestIdentities;
let bizA: string;
let csrfA: string;
let csrfB: string;

function makeRequest(
  url: string,
  options: {
    method?: "GET" | "POST";
    sessionCookie?: string;
    csrfCookie?: string;
    csrfHeader?: string;
    body?: unknown;
  } = {}
): Request {
  const headers: Record<string, string> = {};
  const cookies: string[] = [];
  if (options.sessionCookie) cookies.push(`${SESSION_COOKIE}=${options.sessionCookie}`);
  if (options.csrfCookie) cookies.push(`${CSRF_COOKIE}=${options.csrfCookie}`);
  if (cookies.length > 0) headers["Cookie"] = cookies.join("; ");
  if (options.csrfHeader) headers["X-CSRF-Token"] = options.csrfHeader;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  // Mirror the request's cookies into the mocked next/headers store so the
  // route handlers' cookies() calls observe the same identity.
  cookieStore.clear();
  for (const entry of cookies) {
    const idx = entry.indexOf("=");
    cookieStore.set(entry.slice(0, idx), entry.slice(idx + 1));
  }

  return new NextRequest(url, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

function routeCtx(params: { businessId: string; serviceId?: string }) {
  return { params: Promise.resolve(params) } as never;
}

beforeAll(async () => {
  ids = await seedTestIdentities();
  bizA = (await createBusiness({ ownerUid: ids.ownerA.uid, businessName: "HTTP Biz", businessSlug: "http-biz", businessCategory: "Consulting", timezone: "UTC" })).businessId;
  csrfA = generateCsrfToken();
  csrfB = generateCsrfToken();
});

afterAll(async () => {
  await clearEmulatorData();
});

describe("Phase 8 — services API: CSRF protection", () => {
  it("rejects POST without a CSRF token (403)", async () => {
    const response = await servicesPOST(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        method: "POST",
        sessionCookie: ids.ownerA.sessionCookie,
        body: { action: "create", name: "No CSRF", description: "" },
      }) as never,
      routeCtx({ businessId: bizA })
    );
    expect(response.status).toBe(403);
  });

  it("rejects POST with a mismatched CSRF token (403)", async () => {
    const response = await servicesPOST(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        method: "POST",
        sessionCookie: ids.ownerA.sessionCookie,
        csrfCookie: csrfA,
        csrfHeader: generateCsrfToken(), // different value
        body: { action: "create", name: "Bad CSRF", description: "" },
      }) as never,
      routeCtx({ businessId: bizA })
    );
    expect(response.status).toBe(403);
  });

  it("accepts POST with a matching CSRF token (200)", async () => {
    const response = await servicesPOST(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        method: "POST",
        sessionCookie: ids.ownerA.sessionCookie,
        csrfCookie: csrfA,
        csrfHeader: csrfA,
        body: { action: "create", name: "CSRF OK", description: "" },
      }) as never,
      routeCtx({ businessId: bizA })
    );
    expect(response.status).toBe(200);
    const data = (await response.json()) as { service?: { serviceId: string } };
    expect(data.service?.serviceId).toBeTruthy();
  });
});

describe("Phase 8 — services API: authentication & authorisation", () => {
  it("rejects GET without any session cookie (401)", async () => {
    const response = await servicesGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`) as never,
      routeCtx({ businessId: bizA })
    );
    expect(response.status).toBe(401);
  });

  it("rejects POST for a session without an owner profile (403)", async () => {
    const response = await servicesPOST(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        method: "POST",
        sessionCookie: ids.plainUser.sessionCookie,
        csrfCookie: csrfA,
        csrfHeader: csrfA,
        body: { action: "create", name: "Not Owner", description: "" },
      }) as never,
      routeCtx({ businessId: bizA })
    );
    expect(response.status).toBe(403);
  });

  it("denies cross-business access over HTTP (owner B → owner A's business)", async () => {
    const response = await servicesGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        sessionCookie: ids.ownerB.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA })
    );
    expect(response.status).toBe(404);

    const post = await servicesPOST(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        method: "POST",
        sessionCookie: ids.ownerB.sessionCookie,
        csrfCookie: csrfB,
        csrfHeader: csrfB,
        body: { action: "create", name: "Cross Biz", description: "" },
      }) as never,
      routeCtx({ businessId: bizA })
    );
    expect(post.status).toBe(404);
  });

  it("returns 404 for an unknown business ID", async () => {
    const response = await servicesGET(
      makeRequest(`http://localhost/api/owner/businesses/does-not-exist/services`, {
        sessionCookie: ids.ownerA.sessionCookie,
      }) as never,
      routeCtx({ businessId: "does-not-exist" })
    );
    expect(response.status).toBe(404);
  });

  it("returns 404 for an unknown service ID", async () => {
    const response = await serviceGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services/no-such-service`, {
        sessionCookie: ids.ownerA.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA, serviceId: "no-such-service" })
    );
    expect(response.status).toBe(404);
  });
});

describe("Phase 8 — services API: input validation", () => {
  it("rejects malformed JSON bodies (400)", async () => {
    const request = makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
      method: "POST",
      sessionCookie: ids.ownerA.sessionCookie,
      csrfCookie: csrfA,
      csrfHeader: csrfA,
    });
    const raw = await new NextRequest(request.url, {
      method: "POST",
      headers: request.headers,
      body: "{not json",
    });
    const response = await servicesPOST(raw as never, routeCtx({ businessId: bizA }));
    expect(response.status).toBe(400);
  });

  it("rejects invalid action payloads (400)", async () => {
    const response = await servicesPOST(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        method: "POST",
        sessionCookie: ids.ownerA.sessionCookie,
        csrfCookie: csrfA,
        csrfHeader: csrfA,
        body: { action: "destroy-everything" },
      }) as never,
      routeCtx({ businessId: bizA })
    );
    expect(response.status).toBe(400);
  });

  it("rejects invalid form configurations (400): missing options, bad bounds, duplicate IDs", async () => {
    const svc = await createService(ids.ownerA.uid, bizA, { action: "create", name: "HTTP Form Target", description: "" });
    const post = (body: unknown) =>
      servicesPOST(
        makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
          method: "POST",
          sessionCookie: ids.ownerA.sessionCookie,
          csrfCookie: csrfA,
          csrfHeader: csrfA,
          body,
        }) as never,
        routeCtx({ businessId: bizA })
      );

    // Choice field with no options.
    const noOptions = await post({
      action: "save-form", serviceId: svc.serviceId,
      fields: [{ type: "radio", label: "Pick", required: false, options: [] }],
    });
    expect(noOptions.status).toBe(400);

    // Crossed text length bounds.
    const badBounds = await post({
      action: "save-form", serviceId: svc.serviceId,
      fields: [{ type: "text", label: "Bad", required: false, minLength: 10, maxLength: 2 }],
    });
    expect(badBounds.status).toBe(400);

    // Duplicate field IDs.
    const dupIds = await post({
      action: "save-form", serviceId: svc.serviceId,
      fields: [
        { fieldId: "field_dupe_one", type: "text", label: "One", required: false },
        { fieldId: "field_dupe_one", type: "text", label: "Two", required: false },
      ],
    });
    expect(dupIds.status).toBe(400);

    // Valid form still saves (200) with server-assigned IDs.
    const ok = await post({
      action: "save-form", serviceId: svc.serviceId,
      fields: [{ type: "text", label: "Fine", required: false }],
      formTitle: "Title",
    });
    expect(ok.status).toBe(200);
    const data = (await ok.json()) as { service?: { formFields: { fieldId: string }[]; formTitle?: string } };
    expect(data.service?.formFields[0].fieldId).toMatch(/^field_/);
    expect(data.service?.formTitle).toBe("Title");
  });

  it("rejects mutation actions without a serviceId (400)", async () => {
    const response = await servicesPOST(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        method: "POST",
        sessionCookie: ids.ownerA.sessionCookie,
        csrfCookie: csrfA,
        csrfHeader: csrfA,
        body: { action: "update", name: "No ID", description: "" },
      }) as never,
      routeCtx({ businessId: bizA })
    );
    expect(response.status).toBe(400);
  });
});

describe("Phase 8 — services API: happy path over HTTP", () => {
  it("lists only the owner's own services", async () => {
    const response = await servicesGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        sessionCookie: ids.ownerA.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA })
    );
    expect(response.status).toBe(200);
    const data = (await response.json()) as { services: { name: string }[] };
    expect(data.services.length).toBeGreaterThan(0);
    expect(data.services.map((s) => s.name)).not.toContain("Only B");
  });

  it("a fresh session cookie from the emulator works end-to-end", async () => {
    const token = await passwordSignIn("owner-a@test.local", "pass-123456");
    const { getTestAdmin } = await import("./helpers/emulator");
    const cookie = await getTestAdmin().auth.createSessionCookie(token, { expiresIn: 60 * 60 * 1000 });
    const response = await servicesGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        sessionCookie: cookie,
      }) as never,
      routeCtx({ businessId: bizA })
    );
    expect(response.status).toBe(200);
  });
});
