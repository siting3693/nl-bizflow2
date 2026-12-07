/**
 * Phase 9 HTTP tests — pricing actions on the services API route and the
 * pricing GET route. Exercises the REAL Next.js route handlers with
 * emulator-issued session cookies.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  seedTestIdentities,
  clearEmulatorData,
  type TestIdentities,
} from "./helpers/emulator";
import { SESSION_COOKIE, CSRF_COOKIE } from "@/server/session";
import { generateCsrfToken } from "@/server/csrf";
import { createBusiness } from "@/server/business";
import { createService, saveServiceForm } from "@/server/services";

const cookieStore = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get(name: string) {
      const value = cookieStore.get(name);
      return value === undefined ? undefined : { value };
    },
  }),
}));

import { GET as servicesGET, POST as servicesPOST } from "@/app/api/owner/businesses/[businessId]/services/route";
import { GET as pricingGET } from "@/app/api/owner/businesses/[businessId]/services/[serviceId]/pricing/route";

let ids: TestIdentities;
let bizA: string;
let csrfA: string;
let csrfB: string;
let svcId: string;

function makeRequest(
  url: string,
  options: {
    method?: "GET" | "POST";
    sessionCookie?: string;
    csrfCookie?: string;
    csrfHeader?: string;
    body?: unknown;
  } = {}
): NextRequest {
  const headers: Record<string, string> = {};
  const cookies: string[] = [];
  if (options.sessionCookie) cookies.push(`${SESSION_COOKIE}=${options.sessionCookie}`);
  if (options.csrfCookie) cookies.push(`${CSRF_COOKIE}=${options.csrfCookie}`);
  if (cookies.length > 0) headers["Cookie"] = cookies.join("; ");
  if (options.csrfHeader) headers["X-CSRF-Token"] = options.csrfHeader;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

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

const FORM_FIELDS = [
  { type: "number" as const, label: "Property size (sqft)", required: false },
  { type: "checkbox" as const, label: "Extras", required: false, options: ["Deep Cleaning"] },
];

beforeAll(async () => {
  ids = await seedTestIdentities();
  bizA = (await createBusiness({ ownerUid: ids.ownerA.uid, businessName: "HTTP Pricing Biz", businessSlug: "http-pricing-biz", businessCategory: "Consulting", timezone: "UTC" })).businessId;
  csrfA = generateCsrfToken();
  csrfB = generateCsrfToken();
  const svc = await createService(ids.ownerA.uid, bizA, { action: "create", name: "Priced Service", description: "" });
  await saveServiceForm(ids.ownerA.uid, bizA, svc.serviceId, FORM_FIELDS);
  svcId = svc.serviceId;
});

afterAll(async () => {
  await clearEmulatorData();
});

function post(body: unknown, options: { sessionCookie?: string; csrfCookie?: string; csrfHeader?: string } = {}) {
  return servicesPOST(
    makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
      method: "POST",
      sessionCookie: options.sessionCookie ?? ids.ownerA.sessionCookie,
      csrfCookie: options.csrfCookie ?? csrfA,
      csrfHeader: options.csrfHeader ?? csrfA,
      body,
    }) as never,
    routeCtx({ businessId: bizA })
  );
}

describe("Phase 9 — pricing API over HTTP", () => {
  it("saves pricing (200) and returns version metadata", async () => {
    const response = await post({
      action: "save-pricing",
      serviceId: svcId,
      config: { mode: "dynamic", currency: "MYR", baseRules: [
        { name: "Small", active: true, conditions: [{ fieldId: "field_size", operator: "lt", value: "800" }], amount: 8000 },
      ] },
    });
    // Note: fieldId above is the DRAFT name; real field IDs differ. Expect 400
    // for unknown field — then save with the REAL field ID from the service.
    expect(response.status).toBe(400);

    // Fetch the real field IDs via the services GET route.
    const list = await servicesGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        sessionCookie: ids.ownerA.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA })
    );
    const listData = (await list.json()) as { services: { serviceId: string; formFields: { fieldId: string }[] }[] };
    const service = listData.services.find((s) => s.serviceId === svcId)!;
    const sizeFieldId = service.formFields[0].fieldId;
    const extrasFieldId = service.formFields[1].fieldId;

    const ok = await post({
      action: "save-pricing",
      serviceId: svcId,
      config: {
        mode: "dynamic",
        currency: "MYR",
        baseRules: [
          { name: "Below 800 sqft", active: true, conditions: [{ fieldId: sizeFieldId, operator: "lt", value: "800" }], amount: 8000 },
          { name: "800 sqft or more", active: true, conditions: [{ fieldId: sizeFieldId, operator: "gt", value: "799" }], amount: 12000 },
        ],
        charges: [
          { name: "Deep Cleaning", active: true, conditions: [{ fieldId: extrasFieldId, operator: "contains", value: "Deep Cleaning" }], amount: 5000 },
        ],
      },
    });
    expect(ok.status).toBe(200);
    const data = (await ok.json()) as { versionId: string; versionNumber: number };
    expect(data.versionId).toBeTruthy();
    expect(data.versionNumber).toBe(1);
  });

  it("preview-price computes server-side from the saved config", async () => {
    const list = await servicesGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        sessionCookie: ids.ownerA.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA })
    );
    const listData = (await list.json()) as { services: { serviceId: string; formFields: { fieldId: string }[] }[] };
    const service = listData.services.find((s) => s.serviceId === svcId)!;
    const sizeFieldId = service.formFields[0].fieldId;
    const extrasFieldId = service.formFields[1].fieldId;

    const response = await post({
      action: "preview-price",
      serviceId: svcId,
      answers: { [sizeFieldId]: 1000, [extrasFieldId]: ["Deep Cleaning"] },
    });
    expect(response.status).toBe(200);
    const data = (await response.json()) as { calculation: { ok: boolean; total: number; baseAmount: number; currency: string } };
    expect(data.calculation.ok).toBe(true);
    expect(data.calculation.baseAmount).toBe(12000);
    expect(data.calculation.total).toBe(17000);
    expect(data.calculation.currency).toBe("MYR");
  });

  it("preview-price without saved pricing returns 409", async () => {
    const bare = await createService(ids.ownerA.uid, bizA, { action: "create", name: "No Pricing", description: "" });
    const response = await post({ action: "preview-price", serviceId: bare.serviceId, answers: {} });
    expect(response.status).toBe(409);
  });

  it("GET pricing route returns the active config", async () => {
    const response = await pricingGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services/${svcId}/pricing`, {
        sessionCookie: ids.ownerA.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA, serviceId: svcId })
    );
    expect(response.status).toBe(200);
    const data = (await response.json()) as { pricing: { config: { mode: string; currency: string } | null; versionNumber: number | null } };
    expect(data.pricing.config?.mode).toBe("dynamic");
    expect(data.pricing.config?.currency).toBe("MYR");
    expect(data.pricing.versionNumber).toBe(1);
  });

  it("pricing mutations require CSRF (403 without token)", async () => {
    const response = await servicesPOST(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        method: "POST",
        sessionCookie: ids.ownerA.sessionCookie,
        body: { action: "save-pricing", serviceId: svcId, config: { mode: "quote", currency: "MYR" } },
      }) as never,
      routeCtx({ businessId: bizA })
    );
    expect(response.status).toBe(403);
  });

  it("cross-business pricing access is denied (404)", async () => {
    const response = await pricingGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services/${svcId}/pricing`, {
        sessionCookie: ids.ownerB.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA, serviceId: svcId })
    );
    expect(response.status).toBe(404);
  });

  it("owner B cannot save pricing on owner A's service", async () => {
    const response = await post(
      { action: "save-pricing", serviceId: svcId, config: { mode: "quote", currency: "MYR" } },
      { sessionCookie: ids.ownerB.sessionCookie, csrfCookie: csrfB, csrfHeader: csrfB }
    );
    expect(response.status).toBe(404);
  });

  it("invalid pricing config returns 400 with a readable message", async () => {
    const response = await post({
      action: "save-pricing",
      serviceId: svcId,
      config: { mode: "fixed", currency: "MYR" }, // missing fixedAmount
    });
    expect(response.status).toBe(400);
    const data = (await response.json()) as { error: string };
    expect(data.error).toContain("price");
  });
});

describe("Phase 9 — CSV import over HTTP", () => {
  function fetchFieldIds(): Promise<{ size: string; extras: string }> {
    return servicesGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services`, {
        sessionCookie: ids.ownerA.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA })
    ).then(async (response) => {
      const data = (await response.json()) as { services: { serviceId: string; formFields: { fieldId: string }[] }[] };
      const service = data.services.find((s) => s.serviceId === svcId)!;
      return { size: service.formFields[0].fieldId, extras: service.formFields[1].fieldId };
    });
  }

  function buildCsv(fieldIds: { size: string; extras: string }): string {
    return [
      "rule_type,rule_name,field_id,operator,comparison_value,maximum_value,price_amount,tier_min_qty,quantity_mode,is_active",
      `base,Below 800 sqft,${fieldIds.size},lt,800,,80.00,,,true`,
      `base,800 or more,${fieldIds.size},gt,799,,120.00,,,true`,
      `charge,Deep Cleaning,${fieldIds.extras},contains,Deep Cleaning,,50.00,,,true`,
      "quantity,Volume pricing,,,,,20.00,1,per_unit,true",
      "quantity,Volume pricing,,,,,18.00,6,per_unit,true",
    ].join("\r\n");
  }

  it("preview-csv parses and returns a summary WITHOUT writing anything", async () => {
    const fieldIds = await fetchFieldIds();
    // Give the service an existing pricing version first.
    await post({
      action: "save-pricing",
      serviceId: svcId,
      config: { mode: "fixed", currency: "MYR", fixedAmount: 10000 },
    });
    const before = await pricingGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services/${svcId}/pricing`, {
        sessionCookie: ids.ownerA.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA, serviceId: svcId })
    );
    const beforeData = (await before.json()) as { pricing: { versionNumber: number | null; config: { mode: string } | null } };

    const response = await post({ action: "preview-csv", serviceId: svcId, csv: buildCsv(fieldIds) });
    expect(response.status).toBe(200);
    const data = (await response.json()) as {
      preview: { summary: { totalRows: number; baseRules: number; charges: number; quantityTiers: number; currency: string }; config: { mode: string } };
    };
    expect(data.preview.summary.totalRows).toBe(5);
    expect(data.preview.summary.baseRules).toBe(2);
    expect(data.preview.summary.charges).toBe(1);
    expect(data.preview.summary.quantityTiers).toBe(2);
    expect(data.preview.summary.currency).toBe("MYR");
    expect(data.preview.config.mode).toBe("dynamic");

    // Nothing written: active pricing unchanged after preview.
    const after = await pricingGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services/${svcId}/pricing`, {
        sessionCookie: ids.ownerA.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA, serviceId: svcId })
    );
    const afterData = (await after.json()) as { pricing: { versionNumber: number | null; config: { mode: string } | null } };
    expect(afterData.pricing.config?.mode).toBe(beforeData.pricing.config?.mode);
    expect(afterData.pricing.versionNumber).toBe(beforeData.pricing.versionNumber);
  });

  it("preview-csv with invalid content returns 422 with row/column details, nothing written", async () => {
    const fieldIds = await fetchFieldIds();
    const badCsv = buildCsv(fieldIds).replace("80.00", "eighty");
    const response = await post({ action: "preview-csv", serviceId: svcId, csv: badCsv });
    expect(response.status).toBe(422);
    const data = (await response.json()) as { error: string; details: { row: number; column: string }[] };
    expect(data.error).toContain("nothing was imported");
    expect(data.details[0].column).toBe("price_amount");
  });

  it("import-csv persists a new version atomically and is usable for preview-price", async () => {
    const fieldIds = await fetchFieldIds();
    const response = await post({ action: "import-csv", serviceId: svcId, csv: buildCsv(fieldIds) });
    expect(response.status).toBe(200);
    const data = (await response.json()) as { imported: { versionId: string; versionNumber: number; totalRows: number } };
    expect(data.imported.totalRows).toBe(5);
    expect(data.imported.versionNumber).toBeGreaterThan(1); // previous fixed-price version preserved

    // The imported config is now ACTIVE and calculates server-side.
    // (The CSV included an active quantity rule, so a quantity is required.)
    const preview = await post({
      action: "preview-price",
      serviceId: svcId,
      answers: { [fieldIds.size]: 1000, [fieldIds.extras]: ["Deep Cleaning"] },
      quantity: 3,
    });
    expect(preview.status).toBe(200);
    const previewData = (await preview.json()) as { calculation: { ok: boolean; total: number; baseAmount: number } };
    expect(previewData.calculation.ok).toBe(true);
    expect(previewData.calculation.baseAmount).toBe(12000);
    // base 12000 + quantity 3 x 20.00 (tier 1-5) = 6000 + Deep Cleaning 5000.
    expect(previewData.calculation.total).toBe(23000);
  });

  it("failed import leaves the previous active configuration untouched", async () => {
    const fieldIds = await fetchFieldIds();
    const before = await pricingGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services/${svcId}/pricing`, {
        sessionCookie: ids.ownerA.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA, serviceId: svcId })
    );
    const beforeData = (await before.json()) as { pricing: { versionNumber: number | null } };

    // Unknown field ID → parse failure → 422, no writes.
    const badCsv = buildCsv({ size: "field_bogus", extras: fieldIds.extras });
    const failed = await post({ action: "import-csv", serviceId: svcId, csv: badCsv });
    expect(failed.status).toBe(422);

    const after = await pricingGET(
      makeRequest(`http://localhost/api/owner/businesses/${bizA}/services/${svcId}/pricing`, {
        sessionCookie: ids.ownerA.sessionCookie,
      }) as never,
      routeCtx({ businessId: bizA, serviceId: svcId })
    );
    const afterData = (await after.json()) as { pricing: { versionNumber: number | null } };
    expect(afterData.pricing.versionNumber).toBe(beforeData.pricing.versionNumber);
  });

  it("formula-injection CSV is rejected with 422 and nothing written", async () => {
    const fieldIds = await fetchFieldIds();
    const evil = buildCsv(fieldIds).replace("Below 800 sqft", "=SUM(A1:A9)");
    const response = await post({ action: "import-csv", serviceId: svcId, csv: evil });
    expect(response.status).toBe(422);
  });

  it("oversized CSV is rejected before parsing (400)", async () => {
    const huge = "x".repeat(300 * 1024);
    const response = await post({ action: "import-csv", serviceId: svcId, csv: huge });
    expect(response.status).toBe(400);
  });
});
