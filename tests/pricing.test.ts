/**
 * Phase 9 pricing engine tests — PURE module tests (no emulators needed).
 * Currency formatting, all four modes, conditions per field type,
 * quantity tiers, conflicting base rules, determinism.
 */

import { describe, it, expect } from "vitest";
import {
  calculatePrice,
  formatMoney,
  parseMoneyToMinorUnits,
  selectTier,
  type PricingAnswers,
} from "@/lib/pricing/calculate";
import type { ServiceFormField } from "@/types/services";
import type { BasePricingRule, PricingConfig, PricingCondition } from "@/types/pricing";

const fields: ServiceFormField[] = [
  { fieldId: "field_size", type: "number", label: "Property size (sqft)", required: false },
  { fieldId: "field_deep", type: "checkbox", label: "Extras", required: false, options: ["Deep Cleaning", "Window Cleaning", "Weekend Service"] },
  { fieldId: "field_day", type: "select", label: "Service type", required: false, options: ["Standard", "Premium"] },
  { fieldId: "field_notes", type: "text", label: "Notes", required: false },
  { fieldId: "field_date", type: "date", label: "Preferred date", required: false },
];

function baseRule(name: string, conditions: BasePricingRule["conditions"], amount: number): BasePricingRule {
  return { ruleId: `rule_${name.replace(/\W+/g, "_").toLowerCase()}`, name, active: true, conditions, amount };
}

describe("Phase 9 — currency handling", () => {
  it("formats MYR with 2 decimals and the RM symbol", () => {
    expect(formatMoney(1250, "MYR")).toBe("RM12.50");
    expect(formatMoney(80, "MYR")).toBe("RM0.80");
    expect(formatMoney(0, "MYR")).toBe("RM0.00");
  });

  it("formats JPY with 0 decimals", () => {
    expect(formatMoney(1200, "JPY")).toBe("¥1,200");
  });

  it("groups thousands", () => {
    expect(formatMoney(123456789, "MYR")).toBe("RM1,234,567.89");
  });

  it("parses decimal strings into minor units honouring decimal digits", () => {
    expect(parseMoneyToMinorUnits("12.50", "MYR")).toBe(1250);
    expect(parseMoneyToMinorUnits("12.5", "MYR")).toBe(1250);
    expect(parseMoneyToMinorUnits("12", "MYR")).toBe(1200);
    expect(parseMoneyToMinorUnits("1200", "JPY")).toBe(1200);
    expect(parseMoneyToMinorUnits("1,200.00", "MYR")).toBe(120000);
    expect(parseMoneyToMinorUnits("abc", "MYR")).toBeNull();
    expect(parseMoneyToMinorUnits("12.505", "MYR")).toBeNull();
    expect(parseMoneyToMinorUnits("-5", "MYR")).toBeNull();
  });
});

describe("Phase 9 — fixed and starting modes", () => {
  it("fixed mode returns the exact price", () => {
    const result = calculatePrice({ config: { mode: "fixed", currency: "MYR", fixedAmount: 10000 }, fields, answers: {} });
    expect(result.ok).toBe(true);
    expect(result.total).toBe(10000);
    expect(result.mode).toBe("fixed");
  });

  it("starting mode returns the starting price (display adds 'From')", () => {
    const result = calculatePrice({ config: { mode: "starting", currency: "MYR", fixedAmount: 8000 }, fields, answers: {} });
    expect(result.ok).toBe(true);
    expect(result.total).toBe(8000);
  });

  it("missing fixed amount is a structured error, not zero", () => {
    const result = calculatePrice({ config: { mode: "fixed", currency: "MYR" }, fields, answers: {} });
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("MISSING_FIXED_AMOUNT");
  });

  it("quote mode always succeeds and reports mode quote", () => {
    const result = calculatePrice({ config: { mode: "quote", currency: "MYR" }, fields, answers: {} });
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("quote");
  });
});

describe("Phase 9 — condition operators per field type", () => {
  const conditions = (fieldId: string, operator: PricingCondition["operator"], value?: string, value2?: string) =>
    baseRule("r", [{ fieldId, operator, value, value2 }], 1000);

  const evaluate = (rule: BasePricingRule, answers: PricingAnswers) =>
    calculatePrice({
      config: { mode: "dynamic", currency: "MYR", baseRules: [rule] },
      fields,
      answers,
    });

  it("number: equals / gt / lt / between", () => {
    expect(evaluate(conditions("field_size", "equals", "800"), { field_size: 800 }).ok).toBe(true);
    expect(evaluate(conditions("field_size", "gt", "800"), { field_size: 800 }).ok).toBe(false);
    expect(evaluate(conditions("field_size", "lt", "800"), { field_size: 799 }).ok).toBe(true);
    const between = baseRule("b", [{ fieldId: "field_size", operator: "between", value: "800", value2: "1500" }], 12000);
    expect(evaluate(between, { field_size: 800 }).total).toBe(12000);
    expect(evaluate(between, { field_size: 1500 }).total).toBe(12000);
    expect(evaluate(between, { field_size: 1501 }).error?.code).toBe("NO_MATCHING_BASE_RULE");
  });

  it("checkbox: contains / not_contains", () => {
    expect(evaluate(conditions("field_deep", "contains", "Deep Cleaning"), { field_deep: ["Deep Cleaning", "Window Cleaning"] }).ok).toBe(true);
    expect(evaluate(conditions("field_deep", "contains", "Weekend Service"), { field_deep: ["Deep Cleaning"] }).ok).toBe(false);
    expect(evaluate(conditions("field_deep", "not_contains", "Deep Cleaning"), { field_deep: ["Window Cleaning"] }).ok).toBe(true);
  });

  it("select: equals / not_equals", () => {
    expect(evaluate(conditions("field_day", "equals", "Premium"), { field_day: "premium" }).ok).toBe(true);
    expect(evaluate(conditions("field_day", "not_equals", "Premium"), { field_day: "Standard" }).ok).toBe(true);
    expect(evaluate(conditions("field_day", "not_equals", "Premium"), { field_day: "Premium" }).ok).toBe(false);
  });

  it("text: equals / not_equals / contains (case-insensitive)", () => {
    expect(evaluate(conditions("field_notes", "equals", "urgent"), { field_notes: "Urgent" }).ok).toBe(true);
    expect(evaluate(conditions("field_notes", "contains", "gent"), { field_notes: "Urgent request" }).ok).toBe(true);
    expect(evaluate(conditions("field_notes", "contains", "gent"), { field_notes: "Other" }).ok).toBe(false);
  });

  it("date: before / on / after", () => {
    expect(evaluate(conditions("field_date", "before", "2026-06-01"), { field_date: "2026-05-31" }).ok).toBe(true);
    expect(evaluate(conditions("field_date", "on", "2026-06-01"), { field_date: "2026-06-01" }).ok).toBe(true);
    expect(evaluate(conditions("field_date", "after", "2026-06-01"), { field_date: "2026-06-02" }).ok).toBe(true);
    expect(evaluate(conditions("field_date", "before", "2026-06-01"), { field_date: "2026-06-01" }).ok).toBe(false);
  });

  it("is_answered / is_not_answered", () => {
    expect(evaluate(conditions("field_notes", "is_answered"), { field_notes: "hello" }).ok).toBe(true);
    expect(evaluate(conditions("field_notes", "is_answered"), {}).error?.code).toBe("NO_MATCHING_BASE_RULE");
    expect(evaluate(conditions("field_notes", "is_not_answered"), {}).ok).toBe(true);
  });

  it("multiple conditions combine with AND", () => {
    const rule = baseRule("and", [
      { fieldId: "field_size", operator: "gt", value: "800" },
      { fieldId: "field_day", operator: "equals", value: "Premium" },
    ], 15000);
    expect(evaluate(rule, { field_size: 1000, field_day: "Premium" }).total).toBe(15000);
    expect(evaluate(rule, { field_size: 1000, field_day: "Standard" }).error?.code).toBe("NO_MATCHING_BASE_RULE");
  });

  it("unknown field IDs surface a structured error", () => {
    const rule = conditions("field_missing", "equals", "x");
    expect(evaluate(rule, { field_missing: "x" }).error?.code).toBe("CONDITION_UNKNOWN_FIELD");
  });
});

describe("Phase 9 — dynamic pricing composition", () => {
  const config: PricingConfig = {
    mode: "dynamic",
    currency: "MYR",
    baseRules: [
      baseRule("small", [{ fieldId: "field_size", operator: "lt", value: "800" }], 8000),
      baseRule("medium", [{ fieldId: "field_size", operator: "between", value: "800", value2: "1500" }], 12000),
      baseRule("large", [{ fieldId: "field_size", operator: "gt", value: "1500" }], 18000),
    ],
    charges: [
      baseRule("deep", [{ fieldId: "field_deep", operator: "contains", value: "Deep Cleaning" }], 5000),
      baseRule("window", [{ fieldId: "field_deep", operator: "contains", value: "Window Cleaning" }], 3000),
      baseRule("weekend", [{ fieldId: "field_deep", operator: "contains", value: "Weekend Service" }], 2000),
    ],
    quantity: null,
  };

  it("base + multiple charges sum correctly with a breakdown", () => {
    const result = calculatePrice({
      config,
      fields,
      answers: { field_size: 1000, field_deep: ["Deep Cleaning", "Weekend Service"] },
    });
    expect(result.ok).toBe(true);
    expect(result.baseAmount).toBe(12000);
    expect(result.appliedCharges).toHaveLength(2);
    expect(result.total).toBe(12000 + 5000 + 2000);
    expect(result.matchedBaseRule?.name).toBe("medium");
  });

  it("inactive rules are ignored", () => {
    const withDisabled: PricingConfig = {
      ...config,
      charges: [baseRule("deep", [{ fieldId: "field_deep", operator: "contains", value: "Deep Cleaning" }], 5000)],
    };
    withDisabled.charges![0].active = false;
    const result = calculatePrice({ config: withDisabled, fields, answers: { field_size: 1000, field_deep: ["Deep Cleaning"] } });
    expect(result.appliedCharges).toHaveLength(0);
    expect(result.total).toBe(12000);
  });

  it("conflicting base rules return a clear configuration error", () => {
    const conflicting: PricingConfig = {
      mode: "dynamic",
      currency: "MYR",
      baseRules: [
        baseRule("a", [{ fieldId: "field_day", operator: "equals", value: "Premium" }], 1000),
        baseRule("b", [{ fieldId: "field_size", operator: "gt", value: "0" }], 2000),
      ],
    };
    const result = calculatePrice({ config: conflicting, fields, answers: { field_day: "Premium", field_size: 10 } });
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("CONFLICTING_BASE_RULES");
    expect(result.error?.message).toContain("a");
    expect(result.error?.message).toContain("b");
  });

  it("no matching base rule is an error, never zero", () => {
    // Answered but non-matching values → no rule matches.
    const result = calculatePrice({ config, fields, answers: { field_size: 7000 } });
    // Above all defined bands (lt 800 / 800–1500 / gt 1500 is exhaustive),
    // so use a config with a gap instead:
    const gapConfig: PricingConfig = {
      mode: "dynamic",
      currency: "MYR",
      baseRules: [baseRule("m", [{ fieldId: "field_size", operator: "between", value: "800", value2: "1500" }], 12000)],
    };
    const gapResult = calculatePrice({ config: gapConfig, fields, answers: { field_size: 500 } });
    expect(gapResult.ok).toBe(false);
    expect(gapResult.error?.code).toBe("NO_MATCHING_BASE_RULE");
    // Unanswered condition field → clear MISSING_VALUE failure, not zero.
    const missing = calculatePrice({ config: gapConfig, fields, answers: {} });
    expect(missing.error?.code).toBe("CONDITION_MISSING_VALUE");
    expect(result.ok).toBe(false); // 7000 > 1500 matches "large"... sanity:
    expect(result.total).toBeUndefined();
  });
});

describe("Phase 9 — quantity and tiered pricing", () => {
  it("selectTier picks the highest matching lower bound", () => {
    const tiers = [
      { minQuantity: 1, amount: 2000 },
      { minQuantity: 6, amount: 1800 },
      { minQuantity: 11, amount: 1500 },
    ];
    expect(selectTier(tiers, 1)).toEqual({ minQuantity: 1, amount: 2000 });
    expect(selectTier(tiers, 5)).toEqual({ minQuantity: 1, amount: 2000 });
    expect(selectTier(tiers, 6)).toEqual({ minQuantity: 6, amount: 1800 });
    expect(selectTier(tiers, 11)).toEqual({ minQuantity: 11, amount: 1500 });
    expect(selectTier(tiers, 99)).toEqual({ minQuantity: 11, amount: 1500 });
    expect(selectTier(tiers, 0)).toBeNull();
  });

  it("per_unit mode multiplies tier amount by quantity", () => {
    const result = calculatePrice({
      config: {
        mode: "dynamic",
        currency: "MYR",
        baseRules: [baseRule("base", [], 0)],
        quantity: { ruleId: "rule_qty", name: "Volume pricing", active: true, mode: "per_unit", tiers: [
          { minQuantity: 1, amount: 2000 },
          { minQuantity: 6, amount: 1800 },
          { minQuantity: 11, amount: 1500 },
        ] },
      },
      fields,
      answers: {},
      quantity: 7,
    });
    expect(result.ok).toBe(true);
    expect(result.quantity?.mode).toBe("per_unit");
    expect(result.quantity?.unitAmount).toBe(1800);
    expect(result.quantity?.lineTotal).toBe(12600);
    expect(result.total).toBe(12600);
  });

  it("total mode uses the tier amount directly", () => {
    const result = calculatePrice({
      config: {
        mode: "dynamic",
        currency: "MYR",
        baseRules: [baseRule("base", [], 0)],
        quantity: { ruleId: "rule_qty", name: "Band pricing", active: true, mode: "total", tiers: [
          { minQuantity: 1, amount: 5000 },
          { minQuantity: 10, amount: 40000 },
        ] },
      },
      fields,
      answers: {},
      quantity: 12,
    });
    expect(result.quantity?.lineTotal).toBe(40000);
    expect(result.total).toBe(40000);
  });

  it("quantity + base + charges compose", () => {
    const result = calculatePrice({
      config: {
        mode: "dynamic",
        currency: "MYR",
        baseRules: [baseRule("base", [{ fieldId: "field_day", operator: "equals", value: "Premium" }], 3000)],
        charges: [baseRule("weekend", [{ fieldId: "field_deep", operator: "contains", value: "Weekend Service" }], 2000)],
        quantity: { ruleId: "rule_qty", name: "Per hour", active: true, mode: "per_unit", tiers: [
          { minQuantity: 1, amount: 2000 },
          { minQuantity: 5, amount: 1500 },
        ] },
      },
      fields,
      answers: { field_day: "Premium", field_deep: ["Weekend Service"] },
      quantity: 6,
    });
    expect(result.ok).toBe(true);
    expect(result.baseAmount).toBe(3000);
    expect(result.quantity?.lineTotal).toBe(9000); // 6 × RM15
    expect(result.appliedCharges?.[0].amount).toBe(2000);
    expect(result.total).toBe(3000 + 9000 + 2000);
  });

  it("missing/invalid quantity is a structured error", () => {
    const config: PricingConfig = {
      mode: "dynamic",
      currency: "MYR",
      baseRules: [baseRule("base", [], 1000)],
      quantity: { ruleId: "rule_qty", name: "Q", active: true, mode: "per_unit", tiers: [{ minQuantity: 1, amount: 500 }] },
    };
    expect(calculatePrice({ config, fields, answers: {} }).error?.code).toBe("INVALID_QUANTITY");
    expect(calculatePrice({ config, fields, answers: {}, quantity: 0 }).error?.code).toBe("INVALID_QUANTITY");
    expect(calculatePrice({ config, fields, answers: {}, quantity: 2.5 }).error?.code).toBe("INVALID_QUANTITY");
  });

  it("overlapping tiers are rejected at calculation time (defence in depth)", () => {
    const result = calculatePrice({
      config: {
        mode: "dynamic",
        currency: "MYR",
        baseRules: [baseRule("base", [], 0)],
        quantity: { ruleId: "rule_qty", name: "Bad", active: true, mode: "per_unit", tiers: [
          { minQuantity: 1, amount: 2000 },
          { minQuantity: 3, amount: 1800 },
          { minQuantity: 3, amount: 1500 },
        ] },
      },
      fields,
      answers: {},
      quantity: 4,
    });
    expect(result.error?.code).toBe("TIER_OVERLAP");
  });
});

describe("Phase 9 — determinism and version stamping", () => {
  it("identical inputs produce identical results", () => {
    const input = {
      config: {
        mode: "dynamic" as const,
        currency: "MYR",
        baseRules: [baseRule("m", [{ fieldId: "field_size", operator: "between", value: "800", value2: "1500" }], 12000)],
        charges: [baseRule("w", [{ fieldId: "field_deep", operator: "contains", value: "Window Cleaning" }], 3000)],
      },
      fields,
      answers: { field_size: 900, field_deep: ["Window Cleaning"] } as PricingAnswers,
    };
    const a = calculatePrice(input);
    const b = calculatePrice({ ...input, answers: { ...input.answers } });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("carries the pricing version id through", () => {
    const result = calculatePrice({
      config: { mode: "fixed", currency: "MYR", fixedAmount: 5000 },
      fields, answers: {}, pricingVersionId: "pv_test123",
    });
    expect(result.pricingVersionId).toBe("pv_test123");
  });
});
