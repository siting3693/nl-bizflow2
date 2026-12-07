import type { BusinessId, BusinessSlug } from "@/types/domain";

/**
 * Firestore data structures for the Phase 4 identity/role model.
 *
 * Identity model: one global Firebase Auth identity per person. Application
 * roles live in trusted server-side records (and a platform_admin custom
 * claim for admins). The same UID may hold several roles simultaneously.
 *
 * Multi-tenant DATA isolation: every business-owned record carries a
 * business identifier. (Actual business collections arrive in Phase 5+.)
 */

/** Firestore collection names — single source of truth. */
export const COLLECTIONS = {
  ownerProfiles: "ownerProfiles",
  ownerRegistrations: "ownerRegistrations",
  businesses: "businesses",
  businessMemberships: "businessMemberships",
  businessSlugs: "businessSlugs",
} as const;

/** Server-created intent to register as an owner, awaiting email verification. */
export interface PendingOwnerRegistration {
  ownerUid: string;
  email: string;
  displayName: string;
  createdAt: number;
  updatedAt: number;
}

/**
 * Trusted owner application profile. Created only by the server
 * (POST /api/auth/owner-profile) after verified authentication — never by
 * direct client writes.
 */
export interface OwnerProfile {
  ownerUid: string;
  email: string;
  displayName: string | null;
  /** Set when Phase 5 onboarding creates the business. Null until then. */
  businessId: BusinessId | null;
  status: "active" | "suspended";
  createdAt: number;
  updatedAt: number;
}

/**
 * Business identity record. Created only by the server (Phase 5 onboarding)
 * inside an atomic transaction that also reserves the slug and creates the
 * owner membership. Soft deletion (status "deleted") preserves the document
 * and every historical association permanently.
 */
export interface BusinessRecord {
  id: BusinessId;
  businessName: string;
  businessSlug: BusinessSlug;
  businessCategory: string;
  description: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
  /** IANA timezone identifier (e.g. "Europe/Amsterdam"). */
  timezone: string;
  status: "active" | "deleted";
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  deletedBy: string | null;
}

/**
 * Trusted server-side owner↔business association. One owner UID may hold
 * many memberships (multi-business). Never client-writable; every business
 * operation re-verifies the caller's membership server-side.
 */
export interface BusinessMembershipRecord {
  businessId: BusinessId;
  ownerUid: string;
  role: "owner";
  status: "active";
  createdAt: number;
}

/**
 * Atomic slug reservation registry. Document ID is the lowercased slug.
 * Slugs are reserved forever — even after soft deletion the slug is NOT
 * released, so historical /b/{slug} references stay unambiguous.
 */
export interface BusinessSlugRecord {
  businessId: BusinessId;
  ownerUid: string;
  createdAt: number;
  releasedAt: null;
}
