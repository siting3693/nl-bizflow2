import type { BusinessId } from "@/types/domain";
import type { ServiceId } from "@/types/services";

/**
 * Service pricing (Phase 9).
 *
 * Storage (mirrors the Phase 8 form-versioning pattern):
 *   businesses/{businessId}/services/{serviceId}/pricingVersions/{versionId}
 *   — immutable once written.
 *   The service document holds a pointer: pricingVersionId + currency.
 *
 * Money is stored as INTEGER minor units (e.g. MYR 12.50 → 1250) with the
 * currency's ISO 4217 decimal digits defining the scale. No floats anywhere
 * in calculation. Currency conversion is intentionally NOT implemented.
 *
 * Four pricing modes: fixed | starting | dynamic | quote.
 */

export type PricingVersionId = string;
/** Stable rule identifier — assigned server-side, immutable once created. */
export type PricingRuleId = string;
/** ISO 4217 alpha-3 currency code. */
export type CurrencyCode = string;

export type PricingMode = "fixed" | "starting" | "dynamic" | "quote";

/**
 * Supported currencies (ISO 4217). decimalDigits drives parsing/formatting.
 * MYR is the default when a business has no currency configured.
 */
export const SUPPORTED_CURRENCIES: Record<CurrencyCode, { symbol: string; decimalDigits: number; label: string }> = {
  MYR: { symbol: "RM", decimalDigits: 2, label: "Malaysian Ringgit" },
  USD: { symbol: "$", decimalDigits: 2, label: "US Dollar" },
  EUR: { symbol: "€", decimalDigits: 2, label: "Euro" },
  GBP: { symbol: "£", decimalDigits: 2, label: "British Pound" },
  SGD: { symbol: "S$", decimalDigits: 2, label: "Singapore Dollar" },
  AUD: { symbol: "A$", decimalDigits: 2, label: "Australian Dollar" },
  JPY: { symbol: "¥", decimalDigits: 0, label: "Japanese Yen" },
  CNY: { symbol: "¥", decimalDigits: 2, label: "Chinese Yuan" },
};

export const DEFAULT_CURRENCY: CurrencyCode = "MYR";

/* ── Conditions (reference Phase 8 stable field IDs) ─────────────── */

/**
 * Operators, typed to Phase 8 field types:
 *   text/email/phone: "equals" | "not_equals" | "contains"
 *   number:           "equals" | "gt" | "lt" | "between"
 *   select/radio:     "equals" | "not_equals" (option text)
 *   checkbox:         "contains" | "not_contains" (option text)
 *   date:             "before" | "on" | "after"
 *   all field types:  "is_answered" | "is_not_answered" (required flag
 *                     semantics for the rule — a boolean check on presence)
 * Multiple conditions combine with AND.
 */
export type PricingConditionOperator =
  | "equals"
  | "not_equals"
  | "contains"
  | "not_contains"
  | "gt"
  | "lt"
  | "between"
  | "before"
  | "on"
  | "after"
  | "is_answered"
  | "is_not_answered";

/** Operators allowed per Phase 8 field type. */
export const OPERATORS_BY_FIELD_TYPE: Record<string, readonly PricingConditionOperator[]> = {
  text: ["equals", "not_equals", "contains", "is_answered", "is_not_answered"],
  textarea: ["equals", "not_equals", "contains", "is_answered", "is_not_answered"],
  email: ["equals", "not_equals", "contains", "is_answered", "is_not_answered"],
  phone: ["equals", "not_equals", "contains", "is_answered", "is_not_answered"],
  number: ["equals", "gt", "lt", "between", "is_answered", "is_not_answered"],
  date: ["before", "on", "after", "is_answered", "is_not_answered"],
  select: ["equals", "not_equals", "is_answered", "is_not_answered"],
  radio: ["equals", "not_equals", "is_answered", "is_not_answered"],
  checkbox: ["contains", "not_contains", "is_answered", "is_not_answered"],
};

/** One condition on one Phase 8 form field. */
export interface PricingCondition {
  /** Must reference a fieldId of the service's CURRENT saved form. */
  fieldId: string;
  operator: PricingConditionOperator;
  /** Comparison value as text; interpreted per the field type. */
  value?: string;
  /** Only for operator "between": upper bound. */
  value2?: string;
}

/* ── Rules ───────────────────────────────────────────────────────── */

export interface BasePricingRule {
  ruleId: PricingRuleId;
  name: string;
  /** Human-readable summary, e.g. "When Property Size is 800–1500 sqft". */
  active: boolean;
  conditions: PricingCondition[];
  /** Price in minor units when this rule matches. */
  amount: number;
}

export interface AdditionalChargeRule {
  ruleId: PricingRuleId;
  name: string;
  active: boolean;
  conditions: PricingCondition[];
  /** Charge in minor units added when conditions match. */
  amount: number;
}

/**
 * Quantity pricing: one quantity rule per pricing config. unit means the
 * tier amount is PER UNIT (qty × amount); total means the tier amount is
 * the TOTAL price for that quantity band.
 */
export interface QuantityTier {
  /** Inclusive lower bound. First tier must be 1; tiers must be contiguous. */
  minQuantity: number;
  amount: number;
}

export interface QuantityPricingRule {
  ruleId: PricingRuleId;
  name: string;
  active: boolean;
  mode: "per_unit" | "total";
  tiers: QuantityTier[];
}

/** The complete pricing configuration for one service. */
export interface PricingConfig {
  mode: PricingMode;
  currency: CurrencyCode;
  /** Fixed / starting price in minor units (modes fixed & starting). */
  fixedAmount?: number;
  /** Dynamic mode rules. */
  baseRules?: BasePricingRule[];
  charges?: AdditionalChargeRule[];
  quantity?: QuantityPricingRule | null;
}

/**
 * Immutable pricing version document. The active version is referenced by
 * the service's pricingVersionId pointer.
 */
export interface PricingVersion {
  versionId: PricingVersionId;
  serviceId: ServiceId;
  businessId: BusinessId;
  /** Monotonic version number within the service (1, 2, 3…). */
  versionNumber: number;
  config: PricingConfig;
  savedAt: number;
  savedBy: string;
}

/** Pricing snapshot embedded in Phase 7 website publishing versions. */
export interface PublishedPricingSnapshot {
  mode: PricingMode;
  currency: CurrencyCode;
  fixedAmount?: number;
  /** Base rules included so future phases can render price ranges. */
  baseRules?: BasePricingRule[];
  pricingVersionId: PricingVersionId | null;
}
