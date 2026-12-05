/**
 * Shared utility helpers. Keep this file small; split into focused modules
 * (e.g. format.ts, slug.ts) as real needs emerge in later phases.
 */

/** Derive the public route path for a business website from its slug. */
export function businessWebsitePath(businessSlug: string): string {
  return `/b/${encodeURIComponent(businessSlug)}`;
}
