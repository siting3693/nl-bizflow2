/**
 * Business domain constants shared by client forms and server validation.
 * Keep values in one place so the UI and the server never drift apart.
 */

export const BUSINESS_CATEGORIES = [
  "Auto repair & maintenance",
  "Beauty & spa",
  "Cleaning services",
  "Consulting",
  "Education & tutoring",
  "Event services",
  "Fitness & personal training",
  "Hair & grooming",
  "Home improvement & repair",
  "IT & tech support",
  "Legal services",
  "Photography & video",
  "Real estate services",
  "Tailoring & alterations",
  "Other",
] as const;

export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];

/** Guard so a stale client cannot submit a category the server does not know. */
export function isBusinessCategory(value: string): value is BusinessCategory {
  return (BUSINESS_CATEGORIES as readonly string[]).includes(value);
}
