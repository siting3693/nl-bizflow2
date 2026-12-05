/**
 * Shared utility helpers. Keep this file small; split into focused modules
 * (e.g. format.ts, slug.ts) as real needs emerge in later phases.
 */

/** Derive the public route path for a business website from its slug. */
export function businessWebsitePath(businessSlug: string): string {
  return `/b/${encodeURIComponent(businessSlug)}`;
}

/** Accept same-origin path redirects only; reject protocol-relative/backslash URLs. */
export function safeInternalPath(value: string | null, fallback: string): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  try {
    const url = new URL(value, "https://nlbizflow.invalid");
    if (url.origin !== "https://nlbizflow.invalid") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
