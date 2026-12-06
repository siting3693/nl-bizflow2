/**
 * Phase 7 tests — publishing system, public website resolution, draft/
 * published separation, multi-business isolation.
 *
 * Runs against the Firebase Emulator Suite using REAL server modules.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  getTestAdmin,
  seedTestIdentities,
  clearEmulatorData,
  type TestIdentities,
} from "./helpers/emulator";
import { createBusiness } from "@/server/business";
import { selectWebsiteTemplate, saveWebsiteConfiguration } from "@/server/website";
import {
  getPublicWebsiteBySlug,
  getPublishingStatus,
  publishWebsite,
  unpublishWebsite,
  PublishError,
} from "@/server/publishing";
import { AuthzError } from "@/server/csrf";

let ids: TestIdentities;
let bizA: string; // owner A — published
let bizB: string; // owner A — different template
let bizC: string; // owner B
let bizD: string; // owner A — soft-deleted after publish

function validConfig(templateId: string, name: string): Record<string, unknown> {
  return {
    templateId,
    businessInfo: {
      name,
      description: `${name} — trusted local service.`,
      logoUrl: null,
      contactEmail: "contact@example.test",
      contactPhone: "+31 20 555 0100",
      address: "Main Street 1, Amsterdam",
    },
    heroSection: {
      heading: `Welcome to ${name}`,
      description: "Quality service, every time.",
      imageUrl: null,
      ctaText: "Contact Us",
      ctaVisible: true,
    },
    aboutSection: { title: "About Us", body: "Family-run since 2020.", imageUrl: null, visible: true },
    servicesSection: { heading: "Our Services", intro: "More soon.", visible: true },
    contactSection: {
      heading: "Get in Touch",
      description: "We reply within a day.",
      showEmail: true,
      showPhone: true,
      showAddress: true,
      visible: true,
    },
    footerSection: { description: `${name} BV`, socialLinks: [] },
    theme: {
      primaryColor: "#202B3C",
      accentColor: "#F5C542",
      backgroundColor: "#FFFCF4",
      fontPairing: "jakarta-inter",
      buttonStyle: "rounded",
    },
  };
}

beforeAll(async () => {
  ids = await seedTestIdentities();
  bizA = (await createBusiness({ ownerUid: ids.ownerA.uid, businessName: "Alpha Consulting", businessSlug: "alpha-consulting", businessCategory: "Consulting", timezone: "Europe/Amsterdam" })).businessId;
  bizB = (await createBusiness({ ownerUid: ids.ownerA.uid, businessName: "Beta Beauty", businessSlug: "beta-beauty", businessCategory: "Beauty & spa", timezone: "Europe/Amsterdam" })).businessId;
  bizC = (await createBusiness({ ownerUid: ids.ownerB.uid, businessName: "Gamma Cleaning", businessSlug: "gamma-cleaning", businessCategory: "Cleaning services", timezone: "Europe/Amsterdam" })).businessId;
  bizD = (await createBusiness({ ownerUid: ids.ownerA.uid, businessName: "Delta Doomed", businessSlug: "delta-doomed", businessCategory: "Other", timezone: "UTC" })).businessId;

  // bizA: modern-professional, published v1
  await selectWebsiteTemplate(ids.ownerA.uid, bizA, "modern-professional");
  await saveWebsiteConfiguration(ids.ownerA.uid, bizA, validConfig("modern-professional", "Alpha Consulting"));
  await publishWebsite(ids.ownerA.uid, bizA);

  // bizB: elegant-minimal, saved draft, NOT published
  await selectWebsiteTemplate(ids.ownerA.uid, bizB, "elegant-minimal");
  await saveWebsiteConfiguration(ids.ownerA.uid, bizB, validConfig("elegant-minimal", "Beta Beauty"));

  // bizC: friendly-local, published by owner B
  await selectWebsiteTemplate(ids.ownerB.uid, bizC, "friendly-local");
  await saveWebsiteConfiguration(ids.ownerB.uid, bizC, validConfig("friendly-local", "Gamma Cleaning"));
  await publishWebsite(ids.ownerB.uid, bizC);

  // bizD: published, then business soft-deleted
  await selectWebsiteTemplate(ids.ownerA.uid, bizD, "modern-professional");
  await saveWebsiteConfiguration(ids.ownerA.uid, bizD, validConfig("modern-professional", "Delta Doomed"));
  await publishWebsite(ids.ownerA.uid, bizD);
  const { softDeleteBusiness } = await import("@/server/business");
  await softDeleteBusiness(ids.ownerA.uid, bizD);
});

afterAll(async () => {
  await clearEmulatorData();
});

describe("Phase 7 — public route resolution", () => {
  it("renders a published website by slug without authentication", async () => {
    const site = await getPublicWebsiteBySlug("alpha-consulting");
    expect(site).not.toBeNull();
    expect(site!.configuration.templateId).toBe("modern-professional");
    expect(site!.configuration.businessInfo.name).toBe("Alpha Consulting");
    expect(site!.versionId).toBeTruthy();
  });

  it("returns null for unknown/invalid slugs (no existence leak)", async () => {
    expect(await getPublicWebsiteBySlug("no-such-business")).toBeNull();
    expect(await getPublicWebsiteBySlug("UPPER-case")).toBeNull();
    expect(await getPublicWebsiteBySlug("../../etc")).toBeNull();
    expect(await getPublicWebsiteBySlug("")).toBeNull();
  });

  it("never-published website is inaccessible (draft stays private)", async () => {
    expect(await getPublicWebsiteBySlug("beta-beauty")).toBeNull();
  });

  it("soft-deleted business is inaccessible even though it was published", async () => {
    expect(await getPublicWebsiteBySlug("delta-doomed")).toBeNull();
  });
});

describe("Phase 7 — draft/published separation", () => {
  it("saving a draft does NOT change the public website (v1 stays live)", async () => {
    const cfg = validConfig("modern-professional", "Alpha Consulting");
    (cfg.heroSection as Record<string, unknown>).heading = "DRAFT ONLY — not public";
    await saveWebsiteConfiguration(ids.ownerA.uid, bizA, cfg);

    const site = await getPublicWebsiteBySlug("alpha-consulting");
    expect(site!.configuration.heroSection.heading).toBe("Welcome to Alpha Consulting"); // v1 unchanged
    expect(site!.configuration.heroSection.heading).not.toContain("DRAFT ONLY");
  });

  it("publishing creates a NEW snapshot; old snapshot remains unchanged", async () => {
    const before = await getPublicWebsiteBySlug("alpha-consulting");
    const v1 = before!.versionId;

    const result = await publishWebsite(ids.ownerA.uid, bizA);
    expect(result.versionId).not.toBe(v1);

    const after = await getPublicWebsiteBySlug("alpha-consulting");
    expect(after!.versionId).toBe(result.versionId);
    expect(after!.configuration.heroSection.heading).toContain("DRAFT ONLY"); // new version is live

    // Old snapshot still intact in versions collection
    const db = getTestAdmin().db;
    const oldDoc = await db.collection("businesses").doc(bizA).collection("website").doc("configuration").collection("versions").doc(v1).get();
    expect(oldDoc.exists).toBe(true);
    expect((oldDoc.data() as { configuration: { heroSection: { heading: string } } }).configuration.heroSection.heading).toBe("Welcome to Alpha Consulting");
  });

  it("status reports unpublished changes when draft differs from published", async () => {
    const status = await getPublishingStatus(ids.ownerA.uid, bizA);
    expect(status.publishing.publishStatus).toBe("published");
    expect(status.publishing.hasUnpublishedChanges).toBe(false); // draft == just-published

    const cfg = validConfig("modern-professional", "Alpha Consulting");
    (cfg.aboutSection as Record<string, unknown>).body = "Edited after publish.";
    await saveWebsiteConfiguration(ids.ownerA.uid, bizA, cfg);
    const status2 = await getPublishingStatus(ids.ownerA.uid, bizA);
    expect(status2.publishing.hasUnpublishedChanges).toBe(true);
  });

  it("publishing requires a saved draft; rejected otherwise", async () => {
    const fresh = (await createBusiness({ ownerUid: ids.ownerA.uid, businessName: "No Draft Biz", businessSlug: "no-draft-biz", businessCategory: "Other", timezone: "UTC" })).businessId;
    await expect(publishWebsite(ids.ownerA.uid, fresh)).rejects.toBeInstanceOf(PublishError);
  });
});

describe("Phase 7 — publishing workflow security", () => {
  it("owner A cannot publish/unpublish owner B's business", async () => {
    await expect(publishWebsite(ids.ownerA.uid, bizC)).rejects.toBeInstanceOf(AuthzError);
    await expect(unpublishWebsite(ids.ownerA.uid, bizC)).rejects.toBeInstanceOf(AuthzError);
  });

  it("a customer identity cannot publish", async () => {
    await expect(publishWebsite(ids.customerA.uid, bizA)).rejects.toBeInstanceOf(AuthzError);
  });

  it("a forged business ID is rejected", async () => {
    await expect(publishWebsite(ids.ownerA.uid, "forged-id")).rejects.toBeInstanceOf(AuthzError);
  });

  it("a soft-deleted business cannot be (re)published or unpublished", async () => {
    await expect(publishWebsite(ids.ownerA.uid, bizD)).rejects.toBeInstanceOf(AuthzError);
    await expect(unpublishWebsite(ids.ownerA.uid, bizD)).rejects.toBeInstanceOf(AuthzError);
  });

  it("invalid drafts cannot be published (validation re-run server-side)", async () => {
    const cfg = validConfig("modern-professional", "Alpha Consulting");
    (cfg.theme as Record<string, unknown>).primaryColor = "bogus";
    await saveWebsiteConfiguration(ids.ownerA.uid, bizA, cfg).catch(() => undefined);
    // Save itself rejects invalid config, so publish must also fail if somehow bypassed:
    const { getAdminDb } = await import("@/lib/firebase/admin");
    const cfgRef = getAdminDb().collection("businesses").doc(bizA).collection("website").doc("configuration");
    // Tamper with the stored draft in place (simulates corrupted data); update()
    // keeps publishing metadata intact so later suites are unaffected.
    await cfgRef.update({ "theme.primaryColor": 12345 });
    await expect(publishWebsite(ids.ownerA.uid, bizA)).rejects.toBeInstanceOf(PublishError);
    // Restore a valid value so the draft is publishable again.
    await cfgRef.update({ "theme.primaryColor": "#202B3C" });
  });
});

describe("Phase 7 — unpublishing", () => {
  it("unpublish removes public access but preserves snapshot and slug", async () => {
    await unpublishWebsite(ids.ownerA.uid, bizA);
    expect(await getPublicWebsiteBySlug("alpha-consulting")).toBeNull();

    const status = await getPublishingStatus(ids.ownerA.uid, bizA);
    expect(status.publishing.publishStatus).toBe("unpublished");
    expect(status.publishing.publishedVersionId).toBeTruthy(); // snapshot retained

    // Slug reservation intact
    const db = getTestAdmin().db;
    expect((await db.collection("businessSlugs").doc("alpha-consulting").get()).exists).toBe(true);
  });

  it("republishing after unpublish uses the current draft as a new version", async () => {
    const cfg = validConfig("modern-professional", "Alpha Consulting");
    (cfg.heroSection as Record<string, unknown>).heading = "Republished Edition";
    await saveWebsiteConfiguration(ids.ownerA.uid, bizA, cfg);

    await publishWebsite(ids.ownerA.uid, bizA);
    const site = await getPublicWebsiteBySlug("alpha-consulting");
    expect(site!.configuration.heroSection.heading).toBe("Republished Edition");
  });

  it("unpublishing a non-published website is rejected", async () => {
    await expect(unpublishWebsite(ids.ownerA.uid, bizB)).rejects.toBeInstanceOf(PublishError);
  });
});

describe("Phase 7 — multi-business isolation", () => {
  it("publishing business A does not affect business B or C", async () => {
    const siteA = await getPublicWebsiteBySlug("alpha-consulting");
    const siteC = await getPublicWebsiteBySlug("gamma-cleaning");
    expect(siteA!.configuration.templateId).toBe("modern-professional");
    expect(siteC!.configuration.templateId).toBe("friendly-local");
    expect(siteA!.versionId).not.toBe(siteC!.versionId);
  });

  it("public resolution returns each business's own content", async () => {
    const siteC = await getPublicWebsiteBySlug("gamma-cleaning");
    expect(siteC!.configuration.businessInfo.name).toBe("Gamma Cleaning");
    expect(siteC!.configuration.businessInfo.name).not.toBe("Alpha Consulting");
  });

  it("owner A cannot read owner C's publishing status", async () => {
    await expect(getPublishingStatus(ids.ownerA.uid, bizC)).rejects.toBeInstanceOf(AuthzError);
  });
});
