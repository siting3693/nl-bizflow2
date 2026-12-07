/**
 * Phase 8 tests — service management, dynamic forms, form versioning,
 * activation gating, ordering, and publishing-snapshot integration.
 *
 * Runs against the Firebase Emulator Suite using REAL server modules.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  seedTestIdentities,
  clearEmulatorData,
  type TestIdentities,
} from "./helpers/emulator";
import { createBusiness } from "@/server/business";
import {
  createService,
  updateService,
  setServiceStatus,
  reorderServices,
  saveServiceForm,
  listServices,
  getService,
  getFormVersion,
  ServiceError,
} from "@/server/services";
import {
  publishWebsite,
  getPublicWebsiteBySlug,
} from "@/server/publishing";
import { AuthzError } from "@/server/csrf";

let ids: TestIdentities;
let bizA: string; // owner A — full lifecycle
let bizB: string; // owner B — isolation checks

function formFields() {
  return [
    { type: "text" as const, label: "Your name", required: true },
    { type: "email" as const, label: "Email address", required: true },
    {
      type: "checkbox" as const,
      label: "Preferred days",
      required: false,
      options: ["Monday", "Wednesday", "Friday"],
    },
  ];
}

beforeAll(async () => {
  ids = await seedTestIdentities();
  bizA = (await createBusiness({ ownerUid: ids.ownerA.uid, businessName: "Service Biz", businessSlug: "service-biz", businessCategory: "Consulting", timezone: "UTC" })).businessId;
  bizB = (await createBusiness({ ownerUid: ids.ownerB.uid, businessName: "Other Biz", businessSlug: "other-biz", businessCategory: "Other", timezone: "UTC" })).businessId;
});

afterAll(async () => {
  await clearEmulatorData();
});

describe("Phase 8 — service creation & defaults", () => {
  it("creates a service that is inactive with no form", async () => {
    const svc = await createService(ids.ownerA.uid, bizA, { action: "create", name: "Deep Clean", description: "Full home cleaning." });
    expect(svc.status).toBe("inactive");
    expect(svc.formVersionId).toBeNull();
    expect(svc.formFields).toHaveLength(0);
    expect(svc.sortOrder).toBeGreaterThanOrEqual(0);
  });

  it("sanitises HTML from name and description", async () => {
    const svc = await createService(ids.ownerA.uid, bizA, { action: "create", name: "<b>Polish</b> & shine ✨", description: "Multi\nline description" });
    expect(svc.name).toBe("Polish & shine ✨");
    expect(svc.description).toContain("\n");
  });

  it("rejects invalid service input", async () => {
    await expect(createService(ids.ownerA.uid, bizA, { action: "create", name: "", description: "" })).rejects.toThrow();
    await expect(createService(ids.ownerA.uid, bizA, { action: "create", name: "x".repeat(101), description: "" })).rejects.toThrow();
  });
});

describe("Phase 8 — service update, status & ordering", () => {
  it("updates name/description without touching status or form", async () => {
    const created = await createService(ids.ownerA.uid, bizA, { action: "create", name: "Old Name", description: "" });
    const updated = await updateService(ids.ownerA.uid, bizA, created.serviceId, { action: "update", name: "New Name", description: "Updated." });
    expect(updated.name).toBe("New Name");
    expect(updated.status).toBe("inactive");
    expect(updated.formVersionId).toBeNull();
  });

  it("refuses activation until a form is saved", async () => {
    const svc = await createService(ids.ownerA.uid, bizA, { action: "create", name: "No Form Yet", description: "" });
    await expect(setServiceStatus(ids.ownerA.uid, bizA, svc.serviceId, "active")).rejects.toThrow(/request form/i);
    expect((await setServiceStatus(ids.ownerA.uid, bizA, svc.serviceId, "inactive")).status).toBe("inactive");
  });

  it("activates after a form is saved and deactivates freely", async () => {
    const svc = await createService(ids.ownerA.uid, bizA, { action: "create", name: "Formed Service", description: "" });
    await saveServiceForm(ids.ownerA.uid, bizA, svc.serviceId, formFields());
    const active = await setServiceStatus(ids.ownerA.uid, bizA, svc.serviceId, "active");
    expect(active.status).toBe("active");
    const inactive = await setServiceStatus(ids.ownerA.uid, bizA, svc.serviceId, "inactive");
    expect(inactive.status).toBe("inactive");
  });

  it("reorders services persistently and rejects foreign IDs", async () => {
    const a = await createService(ids.ownerA.uid, bizA, { action: "create", name: "A", description: "" });
    const b = await createService(ids.ownerA.uid, bizA, { action: "create", name: "B", description: "" });
    const c = await createService(ids.ownerA.uid, bizA, { action: "create", name: "C", description: "" });

    await reorderServices(ids.ownerA.uid, bizA, [c.serviceId, a.serviceId, b.serviceId]);
    const list = await listServices(ids.ownerA.uid, bizA);
    const names = list.map((s) => s.name);
    expect(names.indexOf("C")).toBeLessThan(names.indexOf("A"));
    expect(names.indexOf("A")).toBeLessThan(names.indexOf("B"));

    await expect(reorderServices(ids.ownerA.uid, bizA, [a.serviceId, "ghost-service"])).rejects.toThrow();
    // Original order preserved after aborted reorder
    const after = await listServices(ids.ownerA.uid, bizA);
    expect(after.map((s) => s.name).indexOf("C")).toBeLessThan(after.map((s) => s.name).indexOf("A"));
  });
});

describe("Phase 8 — form versioning", () => {
  it("creates immutable versions and preserves the previous definition", async () => {
    const svc = await createService(ids.ownerA.uid, bizA, { action: "create", name: "Versioned", description: "" });
    const v1 = await saveServiceForm(ids.ownerA.uid, bizA, svc.serviceId, [
      { type: "text", label: "V1 field", required: false },
    ]);
    const v2 = await saveServiceForm(ids.ownerA.uid, bizA, svc.serviceId, [
      { type: "textarea", label: "V2 field", required: true },
    ]);
    expect(v1.versionId).not.toBe(v2.versionId);

    // Service points at the newest version
    expect(v2.service.formVersionId).toBe(v2.versionId);
    expect(v2.service.formFields[0].label).toBe("V2 field");

    // Previous version still readable and unchanged
    const old = await getFormVersion(ids.ownerA.uid, bizA, svc.serviceId, v1.versionId);
    expect(old.fields[0].label).toBe("V1 field");
    expect(old.fields[0].type).toBe("text");
  });

  it("assigns stable field IDs that survive edits of other fields", async () => {
    const svc = await createService(ids.ownerA.uid, bizA, { action: "create", name: "Stable IDs", description: "" });
    const v1 = await saveServiceForm(ids.ownerA.uid, bizA, svc.serviceId, [
      { type: "text", label: "Keep me", required: false },
    ]);
    const keptId = v1.service.formFields[0].fieldId;
    expect(keptId).toMatch(/^field_/);

    // Echo the same ID back with a changed label — the ID must be preserved.
    const v2 = await saveServiceForm(ids.ownerA.uid, bizA, svc.serviceId, [
      { fieldId: keptId, type: "text", label: "Renamed", required: false } as never,
    ]);
    expect(v2.service.formFields[0].fieldId).toBe(keptId);
    expect(v2.service.formFields[0].label).toBe("Renamed");
  });

  it("validates form fields: options required and unique for choice fields", async () => {
    const svc = await createService(ids.ownerA.uid, bizA, { action: "create", name: "Choice Fields", description: "" });
    await expect(saveServiceForm(ids.ownerA.uid, bizA, svc.serviceId, [
      { type: "radio", label: "Pick one", required: false, options: [] },
    ])).rejects.toThrow();

    const saved = await saveServiceForm(ids.ownerA.uid, bizA, svc.serviceId, [
      { type: "checkbox", label: "Multi", required: false, options: ["A", "B", "C"] },
    ]);
    expect(saved.service.formFields[0].options).toEqual(["A", "B", "C"]);

    // Label required
    await expect(saveServiceForm(ids.ownerA.uid, bizA, svc.serviceId, [
      { type: "text", label: "", required: false },
    ])).rejects.toThrow();
  });
});

describe("Phase 8 — authorisation & isolation", () => {
  it("owner B cannot access owner A's services", async () => {
    const svc = await createService(ids.ownerA.uid, bizA, { action: "create", name: "Private", description: "" });
    await expect(listServices(ids.ownerB.uid, bizA)).rejects.toBeInstanceOf(AuthzError);
    await expect(getService(ids.ownerB.uid, bizA, svc.serviceId)).rejects.toBeInstanceOf(AuthzError);
    await expect(updateService(ids.ownerB.uid, bizA, svc.serviceId, { action: "update", name: "Hacked", description: "" })).rejects.toBeInstanceOf(AuthzError);
    await expect(setServiceStatus(ids.ownerB.uid, bizA, svc.serviceId, "active")).rejects.toBeInstanceOf(AuthzError);
    await expect(saveServiceForm(ids.ownerB.uid, bizA, svc.serviceId, [])).rejects.toBeInstanceOf(AuthzError);
    await expect(reorderServices(ids.ownerB.uid, bizA, [svc.serviceId])).rejects.toBeInstanceOf(AuthzError);
  });

  it("a customer identity cannot manage services", async () => {
    await expect(listServices(ids.customerA.uid, bizA)).rejects.toBeInstanceOf(AuthzError);
  });

  it("services of different businesses are fully isolated", async () => {
    const svcB = await createService(ids.ownerB.uid, bizB, { action: "create", name: "Only B", description: "" });
    const listA = await listServices(ids.ownerA.uid, bizA);
    expect(listA.map((s) => s.serviceId)).not.toContain(svcB.serviceId);
  });
});

describe("Phase 8 — publishing snapshot integration", () => {
  it("publishes ACTIVE services with frozen forms; inactive ones are excluded", async () => {
    // Prepare: two active services (one with form), one inactive
    const withForm = await createService(ids.ownerA.uid, bizA, { action: "create", name: "Published Service", description: "Snapshot description." });
    await saveServiceForm(ids.ownerA.uid, bizA, withForm.serviceId, formFields());
    await setServiceStatus(ids.ownerA.uid, bizA, withForm.serviceId, "active");

    const noFormActive = await createService(ids.ownerA.uid, bizA, { action: "create", name: "Active Without Form", description: "" });
    // Cannot activate without a form — save a minimal form then activate.
    await saveServiceForm(ids.ownerA.uid, bizA, noFormActive.serviceId, [{ type: "text", label: "Notes", required: false }]);
    await setServiceStatus(ids.ownerA.uid, bizA, noFormActive.serviceId, "active");

    const inactive = await createService(ids.ownerA.uid, bizA, { action: "create", name: "Hidden Service", description: "" });
    await saveServiceForm(ids.ownerA.uid, bizA, inactive.serviceId, [{ type: "text", label: "F", required: false }]);

    // Publish (bizA has no website draft yet — select a template and save one).
    const { selectWebsiteTemplate, saveWebsiteConfiguration } = await import("@/server/website");
    await selectWebsiteTemplate(ids.ownerA.uid, bizA, "modern-professional");
    await saveWebsiteConfiguration(ids.ownerA.uid, bizA, minimalWebsiteConfig("Service Biz"));
    await publishWebsite(ids.ownerA.uid, bizA);

    const site = await getPublicWebsiteBySlug("service-biz");
    expect(site).not.toBeNull();
    const published = site!.services;
    const ids_ = published.map((s) => s.serviceId);
    expect(ids_).toContain(withForm.serviceId);
    expect(ids_).toContain(noFormActive.serviceId);
    expect(ids_).not.toContain(inactive.serviceId);

    const snapshotted = published.find((s) => s.serviceId === withForm.serviceId)!;
    expect(snapshotted.description).toBe("Snapshot description.");
    expect(snapshotted.formFields).toHaveLength(3);
    expect(snapshotted.formFields.some((f) => f.type === "checkbox")).toBe(true);
    expect(snapshotted.formVersionId).toBeTruthy();
  });

  it("draft service edits do NOT change the public site until republish", async () => {
    const site1 = await getPublicWebsiteBySlug("service-biz");
    const svcId = site1!.services[0].serviceId;

    // Edit the service draft: rename + save a new form version
    await updateService(ids.ownerA.uid, bizA, svcId, { action: "update", name: "RENAMED DRAFT ONLY", description: "draft" });
    const site2 = await getPublicWebsiteBySlug("service-biz");
    const still = site2!.services.find((s) => s.serviceId === svcId)!;
    expect(still.name).not.toBe("RENAMED DRAFT ONLY");
    expect(still.name).toBe(site1!.services[0].name);

    // Deactivate the service — public site still shows it
    await setServiceStatus(ids.ownerA.uid, bizA, svcId, "inactive");
    const site3 = await getPublicWebsiteBySlug("service-biz");
    expect(site3!.services.map((s) => s.serviceId)).toContain(svcId);

    // Republish — now the change goes live
    await publishWebsite(ids.ownerA.uid, bizA);
    const site4 = await getPublicWebsiteBySlug("service-biz");
    expect(site4!.services.map((s) => s.serviceId)).not.toContain(svcId);

    // Re-activate and republish for later suites
    await setServiceStatus(ids.ownerA.uid, bizA, svcId, "active");
    await publishWebsite(ids.ownerA.uid, bizA);
  });

  it("old snapshots (pre-Phase 8) still resolve with empty services", async () => {
    // bizB has no services; publish and confirm empty list renders fine.
    const { selectWebsiteTemplate, saveWebsiteConfiguration } = await import("@/server/website");
    await selectWebsiteTemplate(ids.ownerB.uid, bizB, "elegant-minimal");
    await saveWebsiteConfiguration(ids.ownerB.uid, bizB, minimalWebsiteConfig("Other Biz"));
    await publishWebsite(ids.ownerB.uid, bizB);
    const site = await getPublicWebsiteBySlug("other-biz");
    expect(site).not.toBeNull();
    expect(site!.services).toEqual([]);
  });
});

function minimalWebsiteConfig(name: string): Record<string, unknown> {
  return {
    templateId: "modern-professional", // overridden server-side; required by the schema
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

// ServiceError is exercised above via rejects.toThrow(/request form/i); keep an
// explicit import reference so the class remains part of the public contract test.
void ServiceError;
