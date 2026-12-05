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
 * Business identity record (Phase 5 will populate it via onboarding).
 * Retained in the type contract so guards/rule design can reference it;
 * Phase 4 does not create business documents.
 */
export interface BusinessRecord {
  id: BusinessId;
  slug: BusinessSlug;
  ownerUid: string;
  status: "active" | "pending_onboarding" | "suspended";
  createdAt: number;
  updatedAt: number;
}
