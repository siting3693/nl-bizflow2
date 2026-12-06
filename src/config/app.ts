/**
 * Central application configuration.
 * Keep values here framework-agnostic and environment-driven where they vary.
 */

export const APP_NAME = "NL BizFlow";
export const APP_DESCRIPTION =
  "NL BizFlow — service business management platform for small service businesses.";

/**
 * Architectural route targets. Routes exist as placeholders only in Phase 1;
 * their functionality is implemented in later phases.
 */
export const ROUTES = {
  home: "/",
  businessWebsite: (businessSlug: string) => `/b/${businessSlug}`,
  ownerDashboard: "/owner",
  platformAdmin: "/platform-admin",
} as const;
