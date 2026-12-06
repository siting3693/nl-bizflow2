/**
 * Phase 6 tests — website builder, template gallery, draft persistence,
 * multi-business isolation and security.
 *
 * Runs against the Firebase Emulator Suite using the REAL server modules.
 * Run: npx firebase emulators:exec ... "vitest run"
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  getTestAdmin,
  seedTestIdentities,
  clearEmulatorData,
  type TestIdentities,
} from "./helpers/emulator";
import { createBusiness } from "@/server/business";
import {
  getWebsiteConfiguration,
  selectWebsiteTemplate,
  saveWebsiteConfiguration,
  listTemplates,
  WebsiteConfigError,
} from "@/server/website";
import { AuthzError } from "@/server/csrf";
import { COLLECTIONS } from "@/types/firestore";
import type { WebsiteConfiguration } from "@/types/website";
import { doc, getDoc, type Firestore } from "firebase/firestore";

let ids: TestIdentities;
let bizA: string; // owner A — modern-professional
let bizB: string; // owner A — elegant-minimal
let bizC: string; // owner B — friendly-local

beforeAll(async () => {
  ids = await seedTestIdentities();
  bizA = (await createBusiness({
    ownerUid: ids.ownerA.uid,
    businessName: "Biz A Consulting",
    businessSlug: "biz-a-consulting",
    businessCategory: "Consulting",
    timezone: "Europe/Amsterdam",
  })).businessId;
  bizB = (await createBusiness({
    ownerUid: ids.ownerA.uid,
    businessName: "Biz B Beauty",
    businessSlug: "biz-b-beauty",
    businessCategory: "Beauty & spa",
    timezone: "Europe/Amsterdam",
  })).businessId;
  bizC = (await createBusiness({
    ownerUid: ids.ownerB.uid,
    businessName: "Biz C Cleaning",
    businessSlug: "biz-c-cleaning",
    businessCategory: "Cleaning services",
    timezone: "Europe/Amsterdam",
  })).businessId;
});

afterAll(async () => {
  await clearEmulatorData();
});

function validConfig(templateId: string): Record<string, unknown> {
  return {
    templateId,
    businessInfo: {
      name: "Biz A Consulting",
      description: "Trusted consulting services.",
      logoUrl: null,
      contactEmail: "hello@biza.test",
      contactPhone: "+31 20 123 4567",
      address: "Main Street 1, Amsterdam",
    },
    heroSection: {
      heading: "Welcome to Biz A",
      description: "Professional consulting you can rely on.",
      imageUrl: null,
      ctaText: "Contact Us",
      ctaVisible: true,
    },
    aboutSection: { title: "About Us", body: "We are great.", imageUrl: null, visible: true },
    servicesSection: { heading: "Our Services", intro: "Coming soon.", visible: true },
    contactSection: {
      heading: "Get in Touch",
      description: "Reach out.",
      showEmail: true,
      showPhone: true,
      showAddress: true,
      visible: true,
    },
    footerSection: { description: "Biz A", socialLinks: [{ label: "Instagram", url: "https://instagram.com/biza" }] },
    theme: {
      primaryColor: "#202B3C",
      accentColor: "#F5C542",
      backgroundColor: "#FFFCF4",
      fontPairing: "jakarta-inter",
      buttonStyle: "rounded",
    },
  };
}

describe("Phase 6 — template gallery (server registry)", () => {
  it("exposes exactly three distinct templates", () => {
    const templates = listTemplates();
    expect(templates).toHaveLength(3);
    expect(new Set(templates.map((t) => t.id))).toEqual(
      new Set(["modern-professional", "elegant-minimal", "friendly-local"])
    );
    // Distinct default themes — not three recolours of one layout.
    expect(new Set(templates.map((t) => t.defaultTheme.primaryColor)).size).toBe(3);
    expect(new Set(templates.map((t) => t.defaultTheme.fontPairing)).size).toBe(3);
  });
});

describe("Phase 6 — template selection", () => {
  it("creates an initial config prefilled from the business profile", async () => {
    const config = await selectWebsiteTemplate(ids.ownerA.uid, bizA, "modern-professional");
    expect(config.templateId).toBe("modern-professional");
    expect(config.businessInfo.name).toBe("Biz A Consulting"); // from Phase 5 record
    expect(config.heroSection.heading).toContain("Biz A");
    expect(config.status).toBe("draft"); // new configs start as drafts
    const db = getTestAdmin().db;
    const doc = await db.collection(COLLECTIONS.businesses).doc(bizA).collection("website").doc("configuration").get();
    expect(doc.exists).toBe(true);
  });

  it("persists the selection (reload returns the same template)", async () => {
    const reloaded = await getWebsiteConfiguration(ids.ownerA.uid, bizA);
    expect(reloaded?.templateId).toBe("modern-professional");
  });

  it("rejects invalid template IDs", async () => {
    await expect(
      selectWebsiteTemplate(ids.ownerA.uid, bizA, "evil-template" as never)
    ).rejects.toBeInstanceOf(WebsiteConfigError);
  });

  it("switching templates preserves custom content", async () => {
    const cfg = validConfig("modern-professional");
    (cfg.heroSection as Record<string, unknown>).heading = "Custom hero heading";
    await saveWebsiteConfiguration(ids.ownerA.uid, bizA, cfg);

    const after = await selectWebsiteTemplate(ids.ownerA.uid, bizA, "elegant-minimal");
    expect(after.templateId).toBe("elegant-minimal");
    expect(after.heroSection.heading).toBe("Custom hero heading"); // content preserved
  });
});

describe("Phase 6 — draft persistence", () => {
  it("saves and reloads a draft", async () => {
    const cfg = validConfig("modern-professional");
    (cfg.aboutSection as Record<string, unknown>).body = "Updated about copy.";
    const saved = await saveWebsiteConfiguration(ids.ownerA.uid, bizA, cfg);
    expect(saved.status).toBe("saved");
    expect(saved.lastSavedAt).toBeGreaterThan(0);

    const reloaded = await getWebsiteConfiguration(ids.ownerA.uid, bizA);
    expect((reloaded?.aboutSection as { body: string }).body).toBe("Updated about copy.");
  });

  it("rejects invalid configuration fields (XSS/HTML stripped and validated)", async () => {
    const cfg = validConfig("modern-professional");
    (cfg.aboutSection as Record<string, unknown>).body = '<script>alert("xss")</script>Safe text';
    const saved = await saveWebsiteConfiguration(ids.ownerA.uid, bizA, cfg);
    expect((saved.aboutSection as { body: string }).body).not.toContain("<"); // tags stripped, inner text inert

    const bad = validConfig("modern-professional");
    (bad.theme as Record<string, unknown>).primaryColor = "not-a-color";
    await expect(saveWebsiteConfiguration(ids.ownerA.uid, bizA, bad)).rejects.toBeInstanceOf(WebsiteConfigError);

    const badName = validConfig("modern-professional");
    (badName.businessInfo as Record<string, unknown>).name = "";
    await expect(saveWebsiteConfiguration(ids.ownerA.uid, bizA, badName)).rejects.toBeInstanceOf(WebsiteConfigError);
  });

  it("rejects invalid social URLs", async () => {
    const bad = validConfig("modern-professional");
    (bad.footerSection as Record<string, unknown>).socialLinks = [
      { label: "X", url: "javascript:alert(1)" },
    ];
    await expect(saveWebsiteConfiguration(ids.ownerA.uid, bizA, bad)).rejects.toBeInstanceOf(WebsiteConfigError);
  });

  it("accepts null optional fields (empty address/email/phone) from the builder", async () => {
    const cfg = validConfig("modern-professional");
    (cfg.businessInfo as Record<string, unknown>).address = null;
    (cfg.businessInfo as Record<string, unknown>).contactEmail = null;
    (cfg.businessInfo as Record<string, unknown>).contactPhone = null;
    const saved = await saveWebsiteConfiguration(ids.ownerA.uid, bizA, cfg);
    expect((saved.businessInfo as { address: string | null }).address).toBeNull();
  });

  it("preserves multi-line content and Unicode (emoji) while stripping HTML", async () => {
    const cfg = validConfig("modern-professional");
    const multiline = "First line of copy\n\nSecond line with emoji ✨💕\nThird line — dash.";
    (cfg.businessInfo as Record<string, unknown>).description = multiline;
    const saved = await saveWebsiteConfiguration(ids.ownerA.uid, bizA, cfg);
    const desc = (saved.businessInfo as { description: string }).description;
    expect(desc).toContain("Second line with emoji ✨💕");
    expect(desc).toContain("\n"); // newlines preserved
    expect(desc).not.toContain("<");
  });

  it("rejects oversized text fields", async () => {
    const bad = validConfig("modern-professional");
    (bad.aboutSection as Record<string, unknown>).body = "x".repeat(2000);
    await expect(saveWebsiteConfiguration(ids.ownerA.uid, bizA, bad)).rejects.toBeInstanceOf(WebsiteConfigError);
  });
});

describe("Phase 6 — multi-business isolation", () => {
  it("each business keeps an independent template and content", async () => {
    // Restore bizA to modern-professional (an earlier suite switched it).
    await selectWebsiteTemplate(ids.ownerA.uid, bizA, "modern-professional");
    await selectWebsiteTemplate(ids.ownerA.uid, bizB, "elegant-minimal");
    const cfgB = validConfig("elegant-minimal");
    (cfgB.businessInfo as Record<string, unknown>).name = "Biz B Beauty";
    await saveWebsiteConfiguration(ids.ownerA.uid, bizB, cfgB);

    const a = await getWebsiteConfiguration(ids.ownerA.uid, bizA);
    const b = await getWebsiteConfiguration(ids.ownerA.uid, bizB);
    expect(a?.templateId).toBe("modern-professional");
    expect(b?.templateId).toBe("elegant-minimal");
    expect(a?.businessInfo.name).toBe("Biz A Consulting");
    expect(b?.businessInfo.name).toBe("Biz B Beauty");
  });

  it("updating business A does not modify business B", async () => {
    const cfg = validConfig("modern-professional");
    (cfg.heroSection as Record<string, unknown>).description = "A-only description";
    await saveWebsiteConfiguration(ids.ownerA.uid, bizA, cfg);
    const b = await getWebsiteConfiguration(ids.ownerA.uid, bizB);
    expect(b?.heroSection.description).not.toBe("A-only description");
  });

  it("owner A cannot access owner B's website configuration", async () => {
    await expect(getWebsiteConfiguration(ids.ownerA.uid, bizC)).rejects.toBeInstanceOf(AuthzError);
    await expect(selectWebsiteTemplate(ids.ownerA.uid, bizC, "friendly-local")).rejects.toBeInstanceOf(AuthzError);
    await expect(saveWebsiteConfiguration(ids.ownerA.uid, bizC, validConfig("friendly-local"))).rejects.toBeInstanceOf(
      AuthzError
    );
  });

  it("a customer identity cannot access website configuration", async () => {
    await expect(getWebsiteConfiguration(ids.customerA.uid, bizA)).rejects.toBeInstanceOf(AuthzError);
  });

  it("a forged business ID is rejected", async () => {
    await expect(getWebsiteConfiguration(ids.ownerA.uid, "forged-id")).rejects.toBeInstanceOf(AuthzError);
  });
});

describe("Phase 6 — soft-deleted business protection", () => {
  it("cannot create or update a website configuration for a deleted business", async () => {
    const { softDeleteBusiness } = await import("@/server/business");
    const doomed = (await createBusiness({
      ownerUid: ids.ownerA.uid,
      businessName: "Doomed Web",
      businessSlug: "doomed-web",
      businessCategory: "Other",
      timezone: "UTC",
    })).businessId;
    await selectWebsiteTemplate(ids.ownerA.uid, doomed, "modern-professional");
    await softDeleteBusiness(ids.ownerA.uid, doomed);

    // Mutations rejected...
    await expect(selectWebsiteTemplate(ids.ownerA.uid, doomed, "elegant-minimal")).rejects.toBeInstanceOf(AuthzError);
    await expect(saveWebsiteConfiguration(ids.ownerA.uid, doomed, validConfig("modern-professional"))).rejects.toBeInstanceOf(
      AuthzError
    );
    // ...but the archived configuration remains readable (historical preservation).
    const archived = await getWebsiteConfiguration(ids.ownerA.uid, doomed);
    expect(archived?.templateId).toBe("modern-professional");
  });
});

describe("Phase 6 — Firestore rules (default deny for website docs)", () => {
  it("unauthenticated client cannot read website configuration", async () => {
    const { getFirestore, connectFirestoreEmulator } = await import("firebase/firestore");
    const { initializeApp, deleteApp } = await import("firebase/app");
    const app = initializeApp({ projectId: "demo-nlbizflow-test" });
    const db = getFirestore(app);
    try {
      connectFirestoreEmulator(db, "127.0.0.1", 8080);
      const docRef = docPath(db, bizA);
      await expect(getDoc(docRef)).rejects.toThrow();
    } finally {
      await deleteApp(app);
    }
  });
});
function docPath(db: Firestore, businessId: string) {
  return doc(db, "businesses", businessId, "website", "configuration");
}
