/**
 * Slug generation and validation — shared by the client form (live feedback)
 * and the server (authoritative re-validation). The server NEVER trusts the
 * client check; creation re-validates and reserves the slug atomically.
 */

export const SLUG_MIN_LENGTH = 3;
export const SLUG_MAX_LENGTH = 48;

/** Reserved route segments that must never become business slugs (/b/{slug}). */
export const RESERVED_SLUGS = new Set([
  "api", "admin", "owner", "login", "register", "sign-in", "get-started",
  "forgot-password", "verify-email", "email-verified", "email-action",
  "style-guide", "platform-admin", "new", "b",
]);

/**
 * Generate a suggested slug from a business name: lowercase, hyphens for
 * spaces, unsupported characters removed, consecutive/leading/trailing
 * hyphens collapsed. Returns an empty string for names with no usable
 * characters — the caller must then require an explicit slug.
 */
export function suggestSlug(businessName: string): string {
  return businessName
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/^-+|-+$/g, "");
}

export interface SlugValidationResult {
  valid: boolean;
  /** Human-readable reason when invalid; undefined when valid. */
  error?: string;
}

/** Authoritative slug format rules. Uniqueness is enforced server-side only. */
export function validateSlugFormat(slug: string): SlugValidationResult {
  if (!slug) return { valid: false, error: "A slug is required." };
  if (slug.length < SLUG_MIN_LENGTH) {
    return { valid: false, error: `Slug must be at least ${SLUG_MIN_LENGTH} characters.` };
  }
  if (slug.length > SLUG_MAX_LENGTH) {
    return { valid: false, error: `Slug must be at most ${SLUG_MAX_LENGTH} characters.` };
  }
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return { valid: false, error: "Use only lowercase letters, numbers and hyphens." };
  }
  if (slug.startsWith("-") || slug.endsWith("-")) {
    return { valid: false, error: "Slug cannot start or end with a hyphen." };
  }
  if (slug.includes("--")) {
    return { valid: false, error: "Slug cannot contain consecutive hyphens." };
  }
  if (RESERVED_SLUGS.has(slug)) {
    return { valid: false, error: "This slug is reserved by the platform." };
  }
  return { valid: true };
}
