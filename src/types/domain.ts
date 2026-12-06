/**
 * Core domain types for NL BizFlow.
 *
 * These define the multi-tenant (business-isolation) model shape at a type
 * level only. No database logic is implemented in Phase 1.
 *
 * Identity model: Firebase Auth identity is GLOBAL (one UID per person, even
 * across different businesses). Data isolation is business-scoped: records
 * belong to a business, and roles are application-level, independent of the
 * Firebase identity.
 */

export type UserRole = "customer" | "business_owner" | "platform_admin";

/** Every business-owned record must carry this identifier (business isolation key). */
export type BusinessId = string;

/** Public URL identifier for a business website: /b/[businessSlug]. */
export type BusinessSlug = string;
