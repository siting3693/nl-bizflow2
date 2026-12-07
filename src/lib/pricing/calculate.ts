import {
  SUPPORTED_CURRENCIES,
  DEFAULT_CURRENCY,
  type CurrencyCode,
  type PricingConfig,
  type PricingCondition,
} from "@/types/pricing";
import type { ServiceFormField } from "@/types/services";

/**
 * Pure, deterministic pricing calculation engine (Phase 9).
 *
 * No I/O, no Firestore, no "server-only" — usable from the server, the
 * owner preview UI and tests with identical results. All monetary values
 * are integer minor units; the client is never trusted for totals (the
 * server recomputes with this module whenever a price is needed).
 */

/* ── Currency formatting ─────────────────────────────────────────── */

export function currencyInfo(code: CurrencyCode) {
  return SUPPORTED_CURRENCIES[code] ?? SUPPORTED_CURRENCIES[DEFAULT_CURRENCY];
}

/** Format minor units as a display string, e.g. 1250 + MYR → "RM12.50". */
export function formatMoney(minorUnits: number, currency: CurrencyCode): string {
  const info = currencyInfo(currency);
  const negative = minorUnits < 0;
  const abs = Math.abs(minorUnits);
  const whole = Math.floor(abs / 10 ** info.decimalDigits);
  const frac = abs % 10 ** info.decimalDigits;
  const fraction =
    info.decimalDigits > 0
      ? "." + String(frac).padStart(info.decimalDigits, "0")
      : "";
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${info.symbol}${grouped}${fraction}`;
}

/** Parse a decimal string ("12.50") into minor units for the currency. */
export function parseMoneyToMinorUnits(
  text: string,
  currency: CurrencyCode
): number | null {
  const digits = currencyInfo(currency).decimalDigits;
  const cleaned = text.trim().replace(/,/g, ""); // allow thousands separators
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned) || cleaned === "") return null;
  const [wholeText, fracText = ""] = cleaned.split(".");
  const frac = (fracText + "0".repeat(digits)).slice(0, digits);
  return Number(wholeText) * 10 ** digits + Number(frac || "0");
}

/* ── Condition evaluation ────────────────────────────────────────── */

/** Customer answers keyed by Phase 8 fieldId. Values mirror field types. */
export interface PricingAnswers {
  [fieldId: string]: string | number | string[] | undefined;
}

export type ConditionFailure =
  | "UNKNOWN_FIELD"
  | "TYPE_MISMATCH"
  | "INVALID_COMPARISON"
  | "MISSING_VALUE";

function compareNumbers(operator: string, a: number, b: number, b2?: number): boolean {
  switch (operator) {
    case "equals": return a === b;
    case "gt": return a > b;
    case "lt": return a < b;
    case "between": return a >= b && a <= (b2 ?? b);
    default: return false;
  }
}


function asString(value: PricingAnswers[string]): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") return value;
  return String(value);
}

/**
 * Evaluate one condition against the answers. Returns true/false on a
 * successful comparison, or a failure reason when the configuration or
 * answers cannot be evaluated.
 */
export function evaluateCondition(
  condition: PricingCondition,
  fields: ServiceFormField[],
  answers: PricingAnswers
): boolean | ConditionFailure {
  const field = fields.find((f) => f.fieldId === condition.fieldId);
  if (!field) return "UNKNOWN_FIELD";

  const answered = answers[condition.fieldId] !== undefined
    && answers[condition.fieldId] !== null
    && answers[condition.fieldId] !== ""
    && !(Array.isArray(answers[condition.fieldId]) && (answers[condition.fieldId] as string[]).length === 0);

  if (condition.operator === "is_answered") return answered;
  if (condition.operator === "is_not_answered") return !answered;

  // Every other operator requires an answered value.
  if (!answered) return "MISSING_VALUE";

  const value = answers[condition.fieldId];

  switch (field.type) {
    case "text":
    case "textarea":
    case "email":
    case "phone": {
      const a = asString(value);
      if (a === null) return "TYPE_MISMATCH";
      const b = (condition.value ?? "").trim().toLowerCase();
      const av = a.trim().toLowerCase();
      switch (condition.operator) {
        case "equals": return av === b;
        case "not_equals": return av !== b;
        case "contains": return b === "" ? false : av.includes(b);
        default: return "INVALID_COMPARISON";
      }
    }
    case "number": {
      const a = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(a)) return "TYPE_MISMATCH";
      const b = Number((condition.value ?? "").trim());
      if (!Number.isFinite(b)) return "INVALID_COMPARISON";
      const b2 = condition.operator === "between" ? Number((condition.value2 ?? "").trim()) : undefined;
      if (condition.operator === "between" && (b2 === undefined || !Number.isFinite(b2) || b2 < b)) {
        return "INVALID_COMPARISON";
      }
      return compareNumbers(condition.operator, a, b, b2);
    }
    case "date": {
      const a = asString(value);
      if (a === null) return "TYPE_MISMATCH";
      const ta = Date.parse(a);
      const tb = Date.parse((condition.value ?? "").trim());
      if (Number.isNaN(ta) || Number.isNaN(tb)) return "INVALID_COMPARISON";
      switch (condition.operator) {
        case "before": return ta < tb;
        case "on": return ta === tb;
        case "after": return ta > tb;
        default: return "INVALID_COMPARISON";
      }
    }
    case "select":
    case "radio": {
      const a = asString(value);
      if (a === null) return "TYPE_MISMATCH";
      const b = (condition.value ?? "").trim().toLowerCase();
      switch (condition.operator) {
        case "equals": return a.trim().toLowerCase() === b;
        case "not_equals": return a.trim().toLowerCase() !== b;
        default: return "INVALID_COMPARISON";
      }
    }
    case "checkbox": {
      if (!Array.isArray(value)) return "TYPE_MISMATCH";
      const selected = value.map((v) => String(v).trim().toLowerCase());
      const b = (condition.value ?? "").trim().toLowerCase();
      switch (condition.operator) {
        case "contains": return b !== "" && selected.includes(b);
        case "not_contains": return b !== "" && !selected.includes(b);
        default: return "INVALID_COMPARISON";
      }
    }
    default:
      return "INVALID_COMPARISON";
  }
}

function evaluateAllConditions(
  conditions: PricingCondition[],
  fields: ServiceFormField[],
  answers: PricingAnswers
): boolean | ConditionFailure {
  for (const condition of conditions) {
    const result = evaluateCondition(condition, fields, answers);
    if (result === false) return false; // AND: one miss → rule does not apply
    if (typeof result === "string") return result; // propagate failure
  }
  return true;
}

/* ── Quantity tier selection ─────────────────────────────────────── */

export function selectTier(
  tiers: { minQuantity: number; amount: number }[],
  quantity: number
): { minQuantity: number; amount: number } | null {
  let selected: { minQuantity: number; amount: number } | null = null;
  for (const tier of tiers) {
    if (quantity >= tier.minQuantity && (selected === null || tier.minQuantity > selected.minQuantity)) {
      selected = tier;
    }
  }
  return selected;
}

/* ── Calculation result ──────────────────────────────────────────── */

export interface CalculationAppliedCharge {
  ruleId: string;
  name: string;
  amount: number;
}

export interface CalculationResult {
  ok: boolean;
  /** Pricing mode used. */
  mode?: PricingConfig["mode"];
  currency?: CurrencyCode;
  /** Base component before charges and quantity. */
  baseAmount?: number;
  appliedCharges?: CalculationAppliedCharge[];
  /** Quantity pricing detail when configured. */
  quantity?: {
    quantity: number;
    mode: "per_unit" | "total";
    tierMinQuantity: number;
    unitAmount: number;
    lineTotal: number;
  };
  /** Final estimated price in minor units. */
  total?: number;
  /** Which base rule matched (dynamic mode). */
  matchedBaseRule?: { ruleId: string; name: string };
  pricingVersionId?: string;
  /** Failure code + message when ok is false. */
  error?: { code: string; message: string };
}

/* ── Engine ──────────────────────────────────────────────────────── */

export interface CalculatePriceInput {
  config: PricingConfig;
  /** The service's CURRENT form fields (for condition evaluation). */
  fields: ServiceFormField[];
  answers: PricingAnswers;
  /** Customer quantity; required when quantity pricing is configured. */
  quantity?: number;
  pricingVersionId?: string;
}

/**
 * Deterministic price calculation. The same config + answers + quantity
 * always produce the same result. Failures return structured errors —
 * never a silent zero.
 */
export function calculatePrice(input: CalculatePriceInput): CalculationResult {
  const { config } = input;

  if (!SUPPORTED_CURRENCIES[config.currency]) {
    return { ok: false, error: { code: "UNSUPPORTED_CURRENCY", message: `Currency "${config.currency}" is not supported.` } };
  }

  switch (config.mode) {
    case "quote":
      return {
        ok: true,
        mode: "quote",
        currency: config.currency,
        total: 0,
        pricingVersionId: input.pricingVersionId,
        error: undefined,
      };

    case "fixed":
    case "starting": {
      if (typeof config.fixedAmount !== "number" || !Number.isInteger(config.fixedAmount) || config.fixedAmount < 0) {
        return { ok: false, error: { code: "MISSING_FIXED_AMOUNT", message: "A fixed price is required for this pricing mode." } };
      }
      return {
        ok: true,
        mode: config.mode,
        currency: config.currency,
        baseAmount: config.fixedAmount,
        appliedCharges: [],
        total: config.fixedAmount,
        pricingVersionId: input.pricingVersionId,
      };
    }

    case "dynamic":
      return calculateDynamic(input);
  }
}

function calculateDynamic(input: CalculatePriceInput): CalculationResult {
  const { config, fields, answers } = input;
  const baseRules = (config.baseRules ?? []).filter((r) => r.active);
  const charges = (config.charges ?? []).filter((r) => r.active);
  const quantityRule = config.quantity && config.quantity.active ? config.quantity : null;

  /* 1. Quantity pricing (if configured). */
  let quantityDetail: CalculationResult["quantity"];
  let quantityTotal = 0;
  if (quantityRule) {
    const qty = input.quantity;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1) {
      return { ok: false, error: { code: "INVALID_QUANTITY", message: "Enter a quantity of 1 or more to calculate this price." } };
    }
    const tiers = [...quantityRule.tiers].sort((a, b) => a.minQuantity - b.minQuantity);
    // Tier integrity is validated at save time; defend in depth here.
    for (let i = 1; i < tiers.length; i++) {
      if (tiers[i].minQuantity <= tiers[i - 1].minQuantity) {
        return { ok: false, error: { code: "TIER_OVERLAP", message: "The quantity tiers overlap. Fix the pricing configuration." } };
      }
    }
    const tier = selectTier(tiers, qty);
    if (!tier) {
      return { ok: false, error: { code: "NO_MATCHING_TIER", message: "No quantity tier covers this quantity." } };
    }
    const lineTotal = quantityRule.mode === "per_unit" ? tier.amount * qty : tier.amount;
    quantityTotal = lineTotal;
    quantityDetail = {
      quantity: qty,
      mode: quantityRule.mode,
      tierMinQuantity: tier.minQuantity,
      unitAmount: tier.amount,
      lineTotal,
    };
  }

  /* 2. Base price: all matching ACTIVE rules. Exactly one must match. */
  const matched: { ruleId: string; name: string; amount: number }[] = [];
  for (const rule of baseRules) {
    const result = evaluateAllConditions(rule.conditions, fields, answers);
    if (typeof result === "string") {
      return { ok: false, error: { code: "CONDITION_" + result, message: `Rule "${rule.name}" could not be evaluated: ${result.toLowerCase().replace(/_/g, " ")}.` } };
    }
    if (result) matched.push({ ruleId: rule.ruleId, name: rule.name, amount: rule.amount });
  }

  let baseAmount: number;
  let matchedBaseRule: CalculationResult["matchedBaseRule"];
  if (baseRules.length === 0 && !quantityRule) {
    return { ok: false, error: { code: "NO_BASE_RULE", message: "No base pricing rule is configured for this service." } };
  }
  if (baseRules.length > 0) {
    if (matched.length === 0) {
      return { ok: false, error: { code: "NO_MATCHING_BASE_RULE", message: "No base pricing rule matches these selections." } };
    }
    if (matched.length > 1) {
      const names = matched.map((m) => `"${m.name}"`).join(", ");
      return { ok: false, error: { code: "CONFLICTING_BASE_RULES", message: `Multiple base pricing rules match: ${names}. Fix the pricing configuration.` } };
    }
    baseAmount = matched[0].amount;
    matchedBaseRule = { ruleId: matched[0].ruleId, name: matched[0].name };
  } else {
    // Quantity-only configuration: quantity line IS the base.
    baseAmount = quantityTotal;
  }

  /* 3. Additional charges: every matching ACTIVE rule adds its amount. */
  const appliedCharges: CalculationAppliedCharge[] = [];
  for (const rule of charges) {
    const result = evaluateAllConditions(rule.conditions, fields, answers);
    if (typeof result === "string") {
      return { ok: false, error: { code: "CONDITION_" + result, message: `Charge "${rule.name}" could not be evaluated: ${result.toLowerCase().replace(/_/g, " ").toLowerCase()}.` } };
    }
    if (result) appliedCharges.push({ ruleId: rule.ruleId, name: rule.name, amount: rule.amount });
  }

  const chargesTotal = appliedCharges.reduce((sum, c) => sum + c.amount, 0);
  const total = baseAmount + quantityTotal + chargesTotal;

  return {
    ok: true,
    mode: "dynamic",
    currency: config.currency,
    baseAmount,
    appliedCharges,
    quantity: quantityDetail,
    total,
    matchedBaseRule,
    pricingVersionId: input.pricingVersionId,
  };
}
