/**
 * Phase 9 server pricing tests — versioning, validation, isolation.
 * Runs against the Firebase Emulator Suite with real server modules.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { seedTestIdentities, clearEmulatorData, type TestIdentities } from "./helpers/emulator";
import { createBusiness } from "@/server/business";
import { createService, saveServiceForm, ServiceError } from "@/server/services";
import { saveServicePricing, getServicePricing, PricingError } from "@/server/pricing";
import { calculatePrice } from "@/lib/pricing/calculate";
import { AuthzError } from "@/server/csrf";

let ids: TestIdentities;
let bizA: string;
let bizB: string;

const FORM_FIELDS = [
  { type: "number" as const, label: "Property size (sqft)", required: false },
  { type: "checkbox" as const, label: "Extras", required: false, options: ["Deep Cleaning", "Window Cleaning"] },
];

beforeAll(async () => {
  ids = await seedTestIdentities();
  bizA = (await createBusiness({ ownerUid: ids.ownerA.uid, businessName: "Pricing Biz", businessSlug: "pricing-biz", businessCategory: "Consulting", timezone: "UTC" })).businessId;
  bizB = (await createBusiness({ ownerUid: ids.ownerB.uid, businessName: "Pricing Biz B", businessSlug: "pricing-biz-b", businessCategory: "Other", timezone: "UTC" })).businessId;
});

afterAll(async () => {
  await clearEmulatorData();
});

async function serviceWithForm(name: string) {
  const svc = await createService(ids.ownerA.uid, bizA, { action: "create", name, description: "" });
  const saved = await saveServiceForm(ids.ownerA.uid, bizA, svc.serviceId, FORM_FIELDS);
  return saved.service;
}

describe("Phase 9 — pricing save & versioning", () => {
  it("saves a fixed price, stamps the service pointer and currency", async () => {
    const svc = await serviceWithForm("Fixed Service");
    const result = await saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, {
      mode: "fixed",
      currency: "MYR",
      fixedAmount: 10000,
    });
    expect(result.versionNumber).toBe(1);

    const view = await getServicePricing(ids.ownerA.uid, bizA, svc.serviceId);
    expect(view.config?.mode).toBe("fixed");
    expect(view.config?.fixedAmount).toBe(10000);
    expect(view.pricingVersionId).toBe(result.versionId);
    expect(view.versionCount).toBe(1);
    expect(view.versionNumber).toBe(1);
  });

  it("every save creates a new immutable version with a monotonic number; previous preserved", async () => {
    const svc = await serviceWithForm("Versioned Pricing");
    const v1 = await saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, { mode: "starting", currency: "MYR", fixedAmount: 8000 });
    const v2 = await saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, { mode: "fixed", currency: "MYR", fixedAmount: 9500 });

    expect(v1.versionId).not.toBe(v2.versionId);
    expect(v2.versionNumber).toBe(2);

    const view = await getServicePricing(ids.ownerA.uid, bizA, svc.serviceId);
    expect(view.config?.fixedAmount).toBe(9500); // active points at v2
    expect(view.versionCount).toBe(2); // v1 still stored
  });

  it("mode switch preserves the previous configuration version", async () => {
    const svc = await serviceWithForm("Mode Switch");
    await saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, {
      mode: "dynamic",
      currency: "MYR",
      baseRules: [
        { name: "Small", active: true, conditions: [{ fieldId: svc.formFields[0].fieldId, operator: "lt", value: "800" }], amount: 8000 },
      ],
    });
    const switched = await saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, { mode: "quote", currency: "MYR" });
    expect(switched.config.mode).toBe("quote");
    const view = await getServicePricing(ids.ownerA.uid, bizA, svc.serviceId);
    expect(view.versionCount).toBe(2); // dynamic config preserved as version 1
  });

  it("assigns stable rule IDs and preserves echoed ones", async () => {
    const svc = await serviceWithForm("Rule IDs");
    const v1 = await saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, {
      mode: "dynamic",
      currency: "MYR",
      baseRules: [
        { name: "Small", active: true, conditions: [{ fieldId: svc.formFields[0].fieldId, operator: "lt", value: "800" }], amount: 8000 },
      ],
    });
    const keptId = v1.config.baseRules![0].ruleId;
    expect(keptId).toMatch(/^rule_/);

    const v2 = await saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, {
      mode: "dynamic",
      currency: "MYR",
      baseRules: [
        { ruleId: keptId, name: "Small (renamed)", active: true, conditions: [{ fieldId: svc.formFields[0].fieldId, operator: "lt", value: "800" }], amount: 8500 },
        { name: "New rule", active: true, conditions: [{ fieldId: svc.formFields[1].fieldId, operator: "contains", value: "Deep Cleaning" }], amount: 5000 },
      ],
    });
    expect(v2.config.baseRules!.find((r) => r.ruleId === keptId)?.name).toBe("Small (renamed)");
    expect(v2.config.baseRules!.find((r) => r.name === "New rule")?.ruleId).toMatch(/^rule_/);
  });

  it("rejects duplicate rule IDs", async () => {
    const svc = await serviceWithForm("Dup Rules");
    await expect(
      saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, {
        mode: "dynamic",
        currency: "MYR",
        baseRules: [
          { ruleId: "rule_dup_one", name: "A", active: true, conditions: [], amount: 1000 },
          { ruleId: "rule_dup_one", name: "B", active: true, conditions: [], amount: 2000 },
        ],
      })
    ).rejects.toThrow(/duplicate/i);
  });
});

describe("Phase 9 — pricing validation", () => {
  it("rejects invalid currency, negative amounts, non-integer minor units", async () => {
    const svc = await serviceWithForm("Validation");
    await expect(saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, { mode: "fixed", currency: "XYZ", fixedAmount: 100 })).rejects.toBeInstanceOf(PricingError);
    await expect(saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, { mode: "fixed", currency: "MYR", fixedAmount: -5 })).rejects.toBeInstanceOf(PricingError);
    await expect(saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, { mode: "fixed", currency: "MYR", fixedAmount: 12.5 })).rejects.toBeInstanceOf(PricingError);
  });

  it("fixed mode without an amount is rejected", async () => {
    const svc = await serviceWithForm("No Amount");
    await expect(saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, { mode: "fixed", currency: "MYR" })).rejects.toThrow(/enter a price/i);
  });

  it("dynamic mode without any rules is rejected", async () => {
    const svc = await serviceWithForm("No Rules");
    await expect(saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, { mode: "dynamic", currency: "MYR" })).rejects.toThrow(/base pricing rule/i);
  });

  it("conditions referencing unknown form field IDs are rejected", async () => {
    const svc = await serviceWithForm("Unknown Field");
    await expect(
      saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, {
        mode: "dynamic",
        currency: "MYR",
        baseRules: [{ name: "Bad", active: true, conditions: [{ fieldId: "field_does_not_exist", operator: "equals", value: "x" }], amount: 1000 }],
      })
    ).rejects.toThrow(/does not exist/i);
  });

  it("type-inappropriate operators are rejected", async () => {
    const svc = await serviceWithForm("Bad Operator");
    await expect(
      saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, {
        mode: "dynamic",
        currency: "MYR",
        baseRules: [{ name: "Bad", active: true, conditions: [{ fieldId: svc.formFields[0].fieldId, operator: "contains", value: "x" }], amount: 1000 }],
      })
    ).rejects.toThrow(/cannot be used/i);
  });

  it("quantity tiers must start at 1 and not overlap", async () => {
    const svc = await serviceWithForm("Tiers");
    await expect(
      saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, {
        mode: "dynamic",
        currency: "MYR",
        baseRules: [{ name: "Base", active: true, conditions: [], amount: 0 }],
        quantity: { name: "Q", active: true, mode: "per_unit", tiers: [{ minQuantity: 2, amount: 1000 }] },
      })
    ).rejects.toThrow(/first tier must start at quantity 1/i);

    await expect(
      saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, {
        mode: "dynamic",
        currency: "MYR",
        baseRules: [{ name: "Base", active: true, conditions: [], amount: 0 }],
        quantity: { name: "Q", active: true, mode: "per_unit", tiers: [
          { minQuantity: 1, amount: 2000 },
          { minQuantity: 1, amount: 1800 }, // duplicate start
        ] },
      })
    ).rejects.toThrow(/same starting quantity/i);

    // Band tiers (1, 6, 11 — the spec's example) are valid.
    const ok = await saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, {
      mode: "dynamic",
      currency: "MYR",
      baseRules: [{ name: "Base", active: true, conditions: [], amount: 0 }],
      quantity: { name: "Q", active: true, mode: "per_unit", tiers: [
        { minQuantity: 1, amount: 2000 },
        { minQuantity: 6, amount: 1800 },
        { minQuantity: 11, amount: 1500 },
      ] },
    });
    expect(ok.config.quantity?.tiers.map((t) => t.minQuantity)).toEqual([1, 6, 11]);
  });
});

describe("Phase 9 — pricing authorisation & isolation", () => {
  it("owner B cannot read or write owner A's pricing", async () => {
    const svc = await serviceWithForm("Private Pricing");
    await saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, { mode: "fixed", currency: "MYR", fixedAmount: 5000 });
    await expect(getServicePricing(ids.ownerB.uid, bizA, svc.serviceId)).rejects.toBeInstanceOf(AuthzError);
    await expect(saveServicePricing(ids.ownerB.uid, bizA, svc.serviceId, { mode: "fixed", currency: "MYR", fixedAmount: 1 })).rejects.toBeInstanceOf(AuthzError);
    // Cross-business service reference is rejected (service not in bizB).
    await expect(saveServicePricing(ids.ownerB.uid, bizB, svc.serviceId, { mode: "fixed", currency: "MYR", fixedAmount: 1 })).rejects.toThrow(ServiceError);
  });

  it("pricing for an unknown service is a 404-style error", async () => {
    await expect(getServicePricing(ids.ownerA.uid, bizA, "no-such-service")).rejects.toThrow(ServiceError);
  });
});

describe("Phase 9 — saved pricing calculates end-to-end", () => {
  it("a saved dynamic config computes through the engine with real field IDs", async () => {
    const svc = await serviceWithForm("End to End");
    const saved = await saveServicePricing(ids.ownerA.uid, bizA, svc.serviceId, {
      mode: "dynamic",
      currency: "MYR",
      baseRules: [
        { name: "Below 800 sqft", active: true, conditions: [{ fieldId: svc.formFields[0].fieldId, operator: "lt", value: "800" }], amount: 8000 },
        { name: "800–1500 sqft", active: true, conditions: [{ fieldId: svc.formFields[0].fieldId, operator: "between", value: "800", value2: "1500" }], amount: 12000 },
        { name: "Above 1500 sqft", active: true, conditions: [{ fieldId: svc.formFields[0].fieldId, operator: "gt", value: "1500" }], amount: 18000 },
      ],
      charges: [
        { name: "Deep Cleaning", active: true, conditions: [{ fieldId: svc.formFields[1].fieldId, operator: "contains", value: "Deep Cleaning" }], amount: 5000 },
      ],
    });

    const result = calculatePrice({
      config: saved.config,
      fields: svc.formFields,
      answers: { [svc.formFields[0].fieldId]: 1000, [svc.formFields[1].fieldId]: ["Deep Cleaning"] },
      pricingVersionId: saved.versionId,
    });
    expect(result.ok).toBe(true);
    expect(result.total).toBe(17000);
    expect(result.currency).toBe("MYR");
  });
});

describe("Phase 9 — publishing integration", () => {
  it("publish freezes pricing; draft pricing edits stay private until republish", async () => {
    const { publishWebsite, getPublicWebsiteBySlug } = await import("@/server/publishing");
    const { selectWebsiteTemplate, saveWebsiteConfiguration } = await import("@/server/website");
    const { setServiceStatus } = await import("@/server/services");

    const bizC = (await createBusiness({ ownerUid: ids.ownerA.uid, businessName: "Pricing Pub Biz", businessSlug: "pricing-pub-biz", businessCategory: "Consulting", timezone: "UTC" })).businessId;

    // Service with a starting price, activated.
    const svc = await createService(ids.ownerA.uid, bizC, { action: "create", name: "Published Priced", description: "" });
    await saveServiceForm(ids.ownerA.uid, bizC, svc.serviceId, FORM_FIELDS);
    await saveServicePricing(ids.ownerA.uid, bizC, svc.serviceId, { mode: "starting", currency: "MYR", fixedAmount: 8000 });
    await setServiceStatus(ids.ownerA.uid, bizC, svc.serviceId, "active");

    // Unpriced service (still active): pricing must be null.
    const noPricing = await createService(ids.ownerA.uid, bizC, { action: "create", name: "No Pricing Pub", description: "" });
    await saveServiceForm(ids.ownerA.uid, bizC, noPricing.serviceId, FORM_FIELDS);
    await setServiceStatus(ids.ownerA.uid, bizC, noPricing.serviceId, "active");

    await selectWebsiteTemplate(ids.ownerA.uid, bizC, "modern-professional");
    await saveWebsiteConfiguration(ids.ownerA.uid, bizC, minimalWebsiteConfig("Pricing Pub Biz"));
    await publishWebsite(ids.ownerA.uid, bizC);

    const site = await getPublicWebsiteBySlug("pricing-pub-biz");
    expect(site).not.toBeNull();
    const publishedPriced = site!.services.find((s) => s.serviceId === svc.serviceId)!;
    const publishedNoPricing = site!.services.find((s) => s.serviceId === noPricing.serviceId)!;
    expect(publishedPriced.pricing?.mode).toBe("starting");
    expect(publishedPriced.pricing?.fixedAmount).toBe(8000);
    expect(publishedPriced.pricing?.currency).toBe("MYR");
    expect(publishedNoPricing.pricing ?? null).toBeNull();

    // Draft pricing change: NOT public until republish.
    await saveServicePricing(ids.ownerA.uid, bizC, svc.serviceId, { mode: "fixed", currency: "MYR", fixedAmount: 9500 });
    const stillOld = await getPublicWebsiteBySlug("pricing-pub-biz");
    const frozen = stillOld!.services.find((s) => s.serviceId === svc.serviceId)!;
    expect(frozen.pricing?.mode).toBe("starting"); // unchanged
    expect(frozen.pricing?.fixedAmount).toBe(8000);

    // Republish: new pricing goes live.
    await publishWebsite(ids.ownerA.uid, bizC);
    const updated = await getPublicWebsiteBySlug("pricing-pub-biz");
    const live = updated!.services.find((s) => s.serviceId === svc.serviceId)!;
    expect(live.pricing?.mode).toBe("fixed");
    expect(live.pricing?.fixedAmount).toBe(9500);
  });

  it("all four pricing modes round-trip through the publish snapshot", async () => {
    const { publishWebsite, getPublicWebsiteBySlug } = await import("@/server/publishing");
    const { selectWebsiteTemplate, saveWebsiteConfiguration } = await import("@/server/website");
    const { setServiceStatus } = await import("@/server/services");

    const bizD = (await createBusiness({ ownerUid: ids.ownerB.uid, businessName: "Pricing Modes Biz", businessSlug: "pricing-modes-biz", businessCategory: "Other", timezone: "UTC" })).businessId;

    const modes = [
      { name: "Fixed Svc", config: { mode: "fixed" as const, currency: "MYR", fixedAmount: 10000 }, expected: { mode: "fixed" as const, fixedAmount: 10000 } },
      { name: "Starting Svc", config: { mode: "starting" as const, currency: "MYR", fixedAmount: 8000 }, expected: { mode: "starting" as const, fixedAmount: 8000 } },
      { name: "Dynamic Svc", config: { mode: "dynamic" as const, currency: "MYR", baseRules: [{ name: "B", active: true, conditions: [], amount: 5000 }] }, expected: { mode: "dynamic" as const, fixedAmount: undefined } },
      { name: "Quote Svc", config: { mode: "quote" as const, currency: "MYR" }, expected: { mode: "quote" as const, fixedAmount: undefined } },
    ];

    for (const m of modes) {
      const svc = await createService(ids.ownerB.uid, bizD, { action: "create", name: m.name, description: "" });
      await saveServiceForm(ids.ownerB.uid, bizD, svc.serviceId, [
        { type: "number", label: "Size", required: false },
      ]);
      await saveServicePricing(ids.ownerB.uid, bizD, svc.serviceId, m.config);
      await setServiceStatus(ids.ownerB.uid, bizD, svc.serviceId, "active");
    }

    await selectWebsiteTemplate(ids.ownerB.uid, bizD, "modern-professional");
    await saveWebsiteConfiguration(ids.ownerB.uid, bizD, minimalWebsiteConfig("Pricing Modes Biz"));
    await publishWebsite(ids.ownerB.uid, bizD);

    const site = await getPublicWebsiteBySlug("pricing-modes-biz");
    expect(site).not.toBeNull();
    for (const m of modes) {
      const published = site!.services.find((s) => s.name === m.name)!;
      expect(published.pricing?.mode).toBe(m.expected.mode);
      if (m.expected.fixedAmount !== undefined) {
        expect(published.pricing?.fixedAmount).toBe(m.expected.fixedAmount);
      }
    }
  });
});

function minimalWebsiteConfig(name: string): Record<string, unknown> {
  return {
    templateId: "modern-professional",
    businessInfo: {
      name,
      description: `${name} — trusted local service.`,
      logoUrl: null,
      contactEmail: "contact@example.test",
      contactPhone: "",
      address: null,
    },
    heroSection: { heading: `Welcome to ${name}`, description: "Quality service.", imageUrl: null, ctaText: "Contact Us", ctaVisible: true },
    aboutSection: { title: "About Us", body: "Family-run.", imageUrl: null, visible: true },
    servicesSection: { heading: "Our Services", intro: "More soon.", visible: true },
    contactSection: { heading: "Get in Touch", description: "We reply fast.", showEmail: true, showPhone: true, showAddress: true, visible: true },
    footerSection: { description: `${name} BV`, socialLinks: [] },
    theme: { primaryColor: "#202B3C", accentColor: "#F5C542", backgroundColor: "#FFFCF4", fontPairing: "jakarta-inter", buttonStyle: "rounded" },
  };
}
