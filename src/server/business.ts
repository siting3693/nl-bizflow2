import "server-only";
import {
  getAdminDb,
} from "@/lib/firebase/admin";
import {
  COLLECTIONS,
  type BusinessMembershipRecord,
  type BusinessRecord,
  type BusinessSlugRecord,
  type OwnerProfile,
} from "@/types/firestore";
import { AuthzError } from "@/server/csrf";
import {
  SLUG_MAX_LENGTH,
  SLUG_MIN_LENGTH,
  RESERVED_SLUGS,
  validateSlugFormat,
} from "@/lib/business/slug";
import { isBusinessCategory } from "@/lib/business/constants";

/**
 * Server-side business operations (Phase 5).
 *
 * Every operation re-verifies the caller's trusted owner profile and, when a
 * business is involved, its active membership — derived from the verified
 * session UID, never from browser-supplied fields. Admin SDK writes bypass
 * Firestore rules, so these checks ARE the authorisation boundary.
 */

export interface OwnerBusinessView {
  businessId: string;
  businessName: string;
  businessSlug: string;
  businessCategory: string;
  description: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
  timezone: string;
  status: "active" | "deleted";
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

function toView(id: string, doc: BusinessRecord): OwnerBusinessView {
  return {
    businessId: id,
    businessName: doc.businessName,
    businessSlug: doc.businessSlug,
    businessCategory: doc.businessCategory,
    description: doc.description ?? null,
    contactEmail: doc.contactEmail ?? null,
    contactPhone: doc.contactPhone ?? null,
    address: doc.address ?? null,
    timezone: doc.timezone,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    deletedAt: doc.deletedAt ?? null,
  };
}

/** Require an active owner profile for the given UID (server-verified). */
async function requireActiveOwnerProfile(ownerUid: string): Promise<OwnerProfile> {
  const doc = await getAdminDb()
    .collection(COLLECTIONS.ownerProfiles)
    .doc(ownerUid)
    .get();
  const profile = doc.data() as OwnerProfile | undefined;
  if (!doc.exists || !profile || profile.status !== "active") {
    throw new AuthzError("Owner access not provisioned", 403);
  }
  return profile;
}

/**
 * Require that ownerUid holds an active membership in businessId and that
 * the business exists. When requireActiveBusiness is true (all mutating /
 * management operations), a soft-deleted business is rejected.
 */
export async function requireBusinessMembership(
  ownerUid: string,
  businessId: string,
  requireActiveBusiness = true
): Promise<{ business: BusinessRecord; membership: BusinessMembershipRecord }> {
  await requireActiveOwnerProfile(ownerUid);

  const db = getAdminDb();
  const [businessDoc, membershipDoc] = await Promise.all([
    db.collection(COLLECTIONS.businesses).doc(businessId).get(),
    db
      .collection(COLLECTIONS.businessMemberships)
      .where("ownerUid", "==", ownerUid)
      .where("businessId", "==", businessId)
      .limit(1)
      .get(),
  ]);

  if (membershipDoc.empty) {
    // Existence is not leaked: the same error for missing membership and
    // missing business prevents cross-owner existence probing.
    throw new AuthzError("Business not found or not accessible", 404);
  }
  const membership = membershipDoc.docs[0].data() as BusinessMembershipRecord;
  if (membership.status !== "active") {
    throw new AuthzError("Business not found or not accessible", 404);
  }
  if (!businessDoc.exists) {
    throw new AuthzError("Business not found or not accessible", 404);
  }
  const business = businessDoc.data() as BusinessRecord;
  if (requireActiveBusiness && business.status !== "active") {
    throw new AuthzError("This business is no longer active", 409);
  }
  return { business, membership };
}

/** All businesses for an owner (active + soft-deleted), newest first. */
export async function listOwnerBusinesses(ownerUid: string): Promise<{
  active: OwnerBusinessView[];
  deleted: OwnerBusinessView[];
}> {
  await requireActiveOwnerProfile(ownerUid);

  const snapshot = await getAdminDb()
    .collection(COLLECTIONS.businessMemberships)
    .where("ownerUid", "==", ownerUid)
    .where("status", "==", "active")
    .get();

  const businessIds = snapshot.docs.map((d) => (d.data() as BusinessMembershipRecord).businessId);
  const businesses: OwnerBusinessView[] = [];
  for (const businessId of businessIds) {
    const doc = await getAdminDb()
      .collection(COLLECTIONS.businesses)
      .doc(businessId)
      .get();
    if (!doc.exists) continue;
    businesses.push(toView(doc.id, doc.data() as BusinessRecord));
  }
  businesses.sort((a, b) => b.createdAt - a.createdAt);
  return {
    active: businesses.filter((b) => b.status === "active"),
    deleted: businesses.filter((b) => b.status === "deleted"),
  };
}

/** Single business after membership verification (active businesses only). */
export async function getOwnerBusiness(
  ownerUid: string,
  businessId: string
): Promise<OwnerBusinessView> {
  const { business } = await requireBusinessMembership(ownerUid, businessId);
  return toView(businessId, business);
}

/** Read-only archived view of a soft-deleted business. */
export async function getArchivedBusiness(
  ownerUid: string,
  businessId: string
): Promise<OwnerBusinessView> {
  const { business } = await requireBusinessMembership(
    ownerUid,
    businessId,
    false
  );
  if (business.status !== "deleted") {
    throw new AuthzError("Business is not archived", 409);
  }
  return toView(businessId, business);
}

export interface CreateBusinessInput {
  ownerUid: string;
  businessName: string;
  businessSlug: string;
  businessCategory: string;
  description?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  address?: string | null;
  timezone: string;
}

export class SlugTakenError extends Error {
  constructor() {
    super("This web address is already taken.");
  }
}

/** Basic IANA timezone sanity check (tz database names look like Area/Zone). */
function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

function assertBusinessInput(input: CreateBusinessInput): void {
  const name = input.businessName.trim();
  if (name.length < 2 || name.length > 100) {
    throw new AuthzError("Business name must be 2–100 characters.", 400);
  }
  if (!isBusinessCategory(input.businessCategory)) {
    throw new AuthzError("Choose a valid business category.", 400);
  }
  if (!isValidTimezone(input.timezone)) {
    throw new AuthzError("Choose a valid timezone.", 400);
  }
  const slug = input.businessSlug;
  if (
    slug.length < SLUG_MIN_LENGTH ||
    slug.length > SLUG_MAX_LENGTH ||
    RESERVED_SLUGS.has(slug) ||
    !validateSlugFormat(slug).valid
  ) {
    throw new AuthzError("The web address is invalid.", 400);
  }
}

/**
 * Create a business atomically: slug reservation, business document and the
 * trusted owner membership are committed in ONE Firestore transaction. If
 * any step fails nothing is written — no orphaned membership, no half
 * business. The slug registry document ID is the slug itself, so the
 * transaction's create() races safely: two concurrent creations of the same
 * slug cannot both succeed.
 */
export async function createBusiness(
  input: CreateBusinessInput
): Promise<OwnerBusinessView> {
  await requireActiveOwnerProfile(input.ownerUid);
  // Slugs are case-insensitive: normalise before validation and storage.
  input = { ...input, businessSlug: input.businessSlug.toLowerCase() };
  assertBusinessInput(input);

  const db = getAdminDb();
  const slugKey = input.businessSlug.toLowerCase(); // case-insensitive uniqueness
  const slugRef = db.collection(COLLECTIONS.businessSlugs).doc(slugKey);
  const businessRef = db.collection(COLLECTIONS.businesses).doc();
  const membershipRef = db
    .collection(COLLECTIONS.businessMemberships)
    .doc();
  const now = Date.now();

  const businessId = await db.runTransaction(async (transaction) => {
    const slugDoc = await transaction.get(slugRef);
    if (slugDoc.exists) {
      throw new SlugTakenError();
    }
    transaction.create(slugRef, {
      businessId: businessRef.id,
      ownerUid: input.ownerUid,
      createdAt: now,
      releasedAt: null,
    } satisfies BusinessSlugRecord);
    transaction.create(businessRef, {
      businessName: input.businessName.trim(),
      businessSlug: slugKey,
      businessCategory: input.businessCategory,
      description: input.description?.trim() || null,
      contactEmail: input.contactEmail?.trim() || null,
      contactPhone: input.contactPhone?.trim() || null,
      address: input.address?.trim() || null,
      timezone: input.timezone,
      status: "active",
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    } satisfies Omit<BusinessRecord, "id">);
    transaction.create(membershipRef, {
      businessId: businessRef.id,
      ownerUid: input.ownerUid,
      role: "owner",
      status: "active",
      createdAt: now,
    } satisfies BusinessMembershipRecord);
    return businessRef.id;
  });

  return {
    businessId,
    businessName: input.businessName.trim(),
    businessSlug: slugKey,
    businessCategory: input.businessCategory,
    description: input.description?.trim() || null,
    contactEmail: input.contactEmail?.trim() || null,
    contactPhone: input.contactPhone?.trim() || null,
    address: input.address?.trim() || null,
    timezone: input.timezone,
    status: "active",
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

export interface UpdateBusinessInput {
  ownerUid: string;
  businessId: string;
  businessName: string;
  businessCategory: string;
  description?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  address?: string | null;
  timezone: string;
}

/**
 * Edit business information. The slug is deliberately immutable: it is never
 * regenerated when the name changes, and no update path can touch it.
 */
export async function updateBusiness(
  input: UpdateBusinessInput
): Promise<OwnerBusinessView> {
  await requireBusinessMembership(input.ownerUid, input.businessId);

  const name = input.businessName.trim();
  if (name.length < 2 || name.length > 100) {
    throw new AuthzError("Business name must be 2–100 characters.", 400);
  }
  if (!isBusinessCategory(input.businessCategory)) {
    throw new AuthzError("Choose a valid business category.", 400);
  }
  if (!isValidTimezone(input.timezone)) {
    throw new AuthzError("Choose a valid timezone.", 400);
  }

  const now = Date.now();
  await getAdminDb()
    .collection(COLLECTIONS.businesses)
    .doc(input.businessId)
    .update({
      businessName: name,
      businessCategory: input.businessCategory,
      description: input.description?.trim() || null,
      contactEmail: input.contactEmail?.trim() || null,
      contactPhone: input.contactPhone?.trim() || null,
      address: input.address?.trim() || null,
      timezone: input.timezone,
      updatedAt: now,
    });

  const updated = await getAdminDb()
    .collection(COLLECTIONS.businesses)
    .doc(input.businessId)
    .get();
  return toView(input.businessId, updated.data() as BusinessRecord);
}

/**
 * Soft deletion: status → "deleted", deletedAt/deletedBy set, document and
 * memberships preserved. No cascade deletion, no slug release — historical
 * references remain unambiguous and the slug stays reserved forever.
 */
export async function softDeleteBusiness(
  ownerUid: string,
  businessId: string
): Promise<void> {
  await requireBusinessMembership(ownerUid, businessId);

  const now = Date.now();
  await getAdminDb()
    .collection(COLLECTIONS.businesses)
    .doc(businessId)
    .update({
      status: "deleted",
      deletedAt: now,
      deletedBy: ownerUid,
      updatedAt: now,
    });
}

/** Live slug availability check (format + registry lookup). */
export async function checkSlugAvailability(
  ownerUid: string,
  slug: string
): Promise<{ available: boolean; reason?: string }> {
  await requireActiveOwnerProfile(ownerUid);
  const format = validateSlugFormat(slug);
  if (!format.valid) {
    return { available: false, reason: format.error };
  }
  const doc = await getAdminDb()
    .collection(COLLECTIONS.businessSlugs)
    .doc(slug.toLowerCase())
    .get();
  return doc.exists
    ? { available: false, reason: "This web address is already taken." }
    : { available: true };
}
