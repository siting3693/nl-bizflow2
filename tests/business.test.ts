/**
 * Phase 5 security & business-logic tests — multi-business management.
 *
 * Runs against the Firebase Emulator Suite and exercises the REAL server
 * business service (slug reservation, membership verification, soft
 * deletion). Run: npm run test:emulators
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  getTestAdmin,
  seedTestIdentities,
  clearEmulatorData,
  type TestIdentities,
} from "./helpers/emulator";
import {
  createBusiness,
  listOwnerBusinesses,
  getOwnerBusiness,
  updateBusiness,
  softDeleteBusiness,
  checkSlugAvailability,
  getArchivedBusiness,
  SlugTakenError,
} from "@/server/business";
import { requireBusinessMembership } from "@/server/business";
import { AuthzError } from "@/server/csrf";
import { COLLECTIONS } from "@/types/firestore";

let ids: TestIdentities;

const VALID_BASE = {
  businessName: "Bright Auto Care",
  businessCategory: "Auto repair & maintenance",
  timezone: "Europe/Amsterdam",
};

beforeAll(async () => {
  ids = await seedTestIdentities();
});

afterAll(async () => {
  await clearEmulatorData();
});

describe("Phase 5 — multiple businesses per owner", () => {
  it("owner A can create business A, then business B; both appear in the list", async () => {
    const a = await createBusiness({
      ownerUid: ids.ownerA.uid,
      ...VALID_BASE,
      businessSlug: "bright-auto-care",
    });
    expect(a.status).toBe("active");
    expect(a.businessSlug).toBe("bright-auto-care");

    const b = await createBusiness({
      ownerUid: ids.ownerA.uid,
      ...VALID_BASE,
      businessName: "Second Venture",
      businessSlug: "second-venture",
      timezone: "Europe/Amsterdam",
    });
    expect(b.businessId).not.toBe(a.businessId);

    const list = await listOwnerBusinesses(ids.ownerA.uid);
    expect(list.active.map((x) => x.businessId).sort()).toEqual(
      [a.businessId, b.businessId].sort()
    );
  });

  it("updating business A does not modify business B", async () => {
    const list = await listOwnerBusinesses(ids.ownerA.uid);
    // Sorted newest-first; the last entry is business A ("Bright Auto Care").
    const bizB = list.active[0]; // "Second Venture"
    const bizA = list.active[list.active.length - 1]; // "Bright Auto Care"
    expect(bizB.businessName).toBe("Second Venture");
    const updated = await updateBusiness({
      ownerUid: ids.ownerA.uid,
      businessId: bizA.businessId,
      businessName: "Renamed Auto Care",
      businessCategory: "Auto repair & maintenance",
      timezone: "Europe/Amsterdam",
    });
    expect(updated.businessName).toBe("Renamed Auto Care");

    const reloaded = await getOwnerBusiness(ids.ownerA.uid, bizB.businessId);
    expect(reloaded.businessName).toBe("Second Venture");
    // updatedAt bumped only on A
    expect(updated.updatedAt).toBeGreaterThan(updated.createdAt);
  });

  it("timezone is stored and returned correctly", async () => {
    const created = await createBusiness({
      ownerUid: ids.ownerA.uid,
      businessName: "TZ Check",
      businessSlug: "tz-check",
      businessCategory: "Other",
      timezone: "America/New_York",
    });
    expect(created.timezone).toBe("America/New_York");
    const fetched = await getOwnerBusiness(ids.ownerA.uid, created.businessId);
    expect(fetched.timezone).toBe("America/New_York");
  });
});

describe("Phase 5 — slug uniqueness", () => {
  it("rejects a duplicate slug (case-insensitive) with SlugTakenError", async () => {
    await expect(
      createBusiness({
        ownerUid: ids.ownerB.uid,
        ...VALID_BASE,
        businessSlug: "BRIGHT-AUTO-CARE",
      })
    ).rejects.toBeInstanceOf(SlugTakenError);
  });

  it("slug-check reports availability correctly for the owner", async () => {
    const taken = await checkSlugAvailability(ids.ownerA.uid, "bright-auto-care");
    expect(taken.available).toBe(false);
    const free = await checkSlugAvailability(ids.ownerA.uid, "totally-free-slug");
    expect(free.available).toBe(true);
    const bad = await checkSlugAvailability(ids.ownerA.uid, "owner");
    expect(bad.available).toBe(false); // reserved route
    const short = await checkSlugAvailability(ids.ownerA.uid, "ab");
    expect(short.available).toBe(false); // too short
  });

  it("concurrent creation attempts cannot both reserve the same slug", async () => {
    const results = await Promise.allSettled([
      createBusiness({
        ownerUid: ids.ownerA.uid,
        ...VALID_BASE,
        businessName: "Race One",
        businessSlug: "race-slug",
      }),
      createBusiness({
        ownerUid: ids.ownerB.uid,
        ...VALID_BASE,
        businessName: "Race Two",
        businessSlug: "race-slug",
      }),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });
});

describe("Phase 5 — cross-owner isolation", () => {
  it("owner A cannot read owner B's business", async () => {
    // Owner B has no business yet from earlier suites; create one for B.
    await createBusiness({
      ownerUid: ids.ownerB.uid,
      ...VALID_BASE,
      businessName: "Owner B Salon",
      businessSlug: "owner-b-salon",
      businessCategory: "Beauty & spa",
    });
    const listB = await listOwnerBusinesses(ids.ownerB.uid);
    expect(listB.active.length).toBeGreaterThan(0);
    const bizB = listB.active[0];
    await expect(getOwnerBusiness(ids.ownerA.uid, bizB.businessId)).rejects.toBeInstanceOf(
      AuthzError
    );
  });

  it("owner A cannot update owner B's business", async () => {
    const listB = await listOwnerBusinesses(ids.ownerB.uid);
    const bizB = listB.active[0];
    await expect(
      updateBusiness({
        ownerUid: ids.ownerA.uid,
        businessId: bizB.businessId,
        businessName: "Hacked Name",
        businessCategory: "Other",
        timezone: "UTC",
      })
    ).rejects.toBeInstanceOf(AuthzError);
  });

  it("owner A cannot soft-delete owner B's business", async () => {
    const listB = await listOwnerBusinesses(ids.ownerB.uid);
    const bizB = listB.active[0];
    await expect(
      softDeleteBusiness(ids.ownerA.uid, bizB.businessId)
    ).rejects.toBeInstanceOf(AuthzError);
    // B's business must still be active.
    const stillThere = await getOwnerBusiness(ids.ownerB.uid, bizB.businessId);
    expect(stillThere.status).toBe("active");
  });

  it("membership checks reject a forged/unknown business ID", async () => {
    await expect(
      requireBusinessMembership(ids.ownerA.uid, "forged-business-id")
    ).rejects.toBeInstanceOf(AuthzError);
  });

  it("a customer identity (no owner profile) cannot create businesses", async () => {
    await expect(
      createBusiness({
        ownerUid: ids.customerA.uid,
        ...VALID_BASE,
        businessSlug: "customer-attempt",
      })
    ).rejects.toBeInstanceOf(AuthzError);
  });
});

describe("Phase 5 — soft deletion", () => {
  it("soft-delete sets status/deletedAt/deletedBy and hides from active list", async () => {
    const created = await createBusiness({
      ownerUid: ids.ownerA.uid,
      ...VALID_BASE,
      businessName: "Doomed Salon",
      businessSlug: "doomed-salon",
      businessCategory: "Beauty & spa",
    });
    await softDeleteBusiness(ids.ownerA.uid, created.businessId);

    // Active operations now rejected.
    await expect(getOwnerBusiness(ids.ownerA.uid, created.businessId)).rejects.toBeInstanceOf(
      AuthzError
    );

    // Archived read-only view works and reports deletedAt/deletedBy.
    const archived = await getArchivedBusiness(ids.ownerA.uid, created.businessId);
    expect(archived.status).toBe("deleted");
    expect(archived.deletedAt).toBeGreaterThan(0);

    const db = getTestAdmin().db;
    const doc = await db.collection(COLLECTIONS.businesses).doc(created.businessId).get();
    expect(doc.exists).toBe(true); // document preserved
    const data = doc.data();
    expect(data?.status).toBe("deleted");
    expect(data?.deletedBy).toBe(ids.ownerA.uid);
    expect(data?.deletedAt).toBeGreaterThan(0);

    // Membership preserved.
    const memberships = await db
      .collection(COLLECTIONS.businessMemberships)
      .where("businessId", "==", created.businessId)
      .get();
    expect(memberships.size).toBe(1);

    // Active list excludes it; archived section includes it.
    const list = await listOwnerBusinesses(ids.ownerA.uid);
    expect(list.active.map((b) => b.businessId)).not.toContain(created.businessId);
    expect(list.deleted.map((b) => b.businessId)).toContain(created.businessId);
  });

  it("a deleted business's slug remains reserved", async () => {
    const check = await checkSlugAvailability(ids.ownerA.uid, "doomed-salon");
    expect(check.available).toBe(false);
  });

  it("operations on a deleted business are rejected as inactive", async () => {
    const list = await listOwnerBusinesses(ids.ownerA.uid);
    const archivedBiz = list.deleted[0];
    await expect(
      updateBusiness({
        ownerUid: ids.ownerA.uid,
        businessId: archivedBiz.businessId,
        businessName: "Zombie",
        businessCategory: "Other",
        timezone: "UTC",
      })
    ).rejects.toBeInstanceOf(AuthzError);
    await expect(
      softDeleteBusiness(ids.ownerA.uid, archivedBiz.businessId)
    ).rejects.toBeInstanceOf(AuthzError);
  });
});

describe("Phase 5 — input validation", () => {
  it("rejects invalid names, categories and timezones", async () => {
    await expect(
      createBusiness({
        ownerUid: ids.ownerB.uid,
        ...VALID_BASE,
        businessName: "x",
        businessSlug: "valid-slug",
      })
    ).rejects.toBeInstanceOf(AuthzError);
    await expect(
      createBusiness({
        ownerUid: ids.ownerB.uid,
        ...VALID_BASE,
        businessName: "Valid Name",
        businessCategory: "Made-up category",
        businessSlug: "valid-slug",
      })
    ).rejects.toBeInstanceOf(AuthzError);
    await expect(
      createBusiness({
        ownerUid: ids.ownerB.uid,
        ...VALID_BASE,
        businessName: "Valid Name",
        businessSlug: "valid-slug",
        timezone: "Not/AZone",
      })
    ).rejects.toBeInstanceOf(AuthzError);
    await expect(
      createBusiness({
        ownerUid: ids.ownerB.uid,
        ...VALID_BASE,
        businessName: "Valid Name",
        businessSlug: "-bad-slug-",
      })
    ).rejects.toBeInstanceOf(AuthzError);
  });
});
