/**
 * Phase 9 CSV import tests — pure module tests (no emulators).
 * Template generation, parsing, validation, formula-injection guards.
 */

import { describe, it, expect } from "vitest";
import {
  generateCsvTemplate,
  parseCsvLine,
  parsePricingCsv,
  csvRulesToConfig,
  CSV_HEADERS,
  CSV_MAX_BYTES,
} from "@/lib/pricing/csv";
import type { ServiceFormField } from "@/types/services";

const fields: ServiceFormField[] = [
  { fieldId: "field_size", type: "number", label: "Property size (sqft)", required: false },
  { fieldId: "field_deep", type: "checkbox", label: "Extras", required: false, options: ["Deep Cleaning", "Window Cleaning"] },
  { fieldId: "field_day", type: "select", label: "Service type", required: false, options: ["Standard", "Premium"] },
];

const VALID_CSV = [
  CSV_HEADERS.join(","),
  "base,Below 800 sqft,field_size,lt,800,,80.00,,,true",
  "base,800 or more,field_size,between,800,1500,120.00,,,true",
  "charge,Deep Cleaning,field_deep,contains,Deep Cleaning,,50.00,,,true",
  "charge,Window Cleaning,field_deep,contains,Window Cleaning,,30.00,,,true",
  "quantity,Volume pricing,,,,,20.00,1,per_unit,true",
  "quantity,Volume pricing,,,,,18.00,6,per_unit,true",
  "quantity,Volume pricing,,,,,15.00,11,per_unit,true",
].join("\r\n");

describe("Phase 9 — CSV template", () => {
  it("generates a template with the documented headers and example rows", () => {
    const template = generateCsvTemplate([{ fieldId: "field_size", label: "Size" }]);
    const lines = template.split("\r\n").filter(Boolean);
    expect(lines[0]).toBe(CSV_HEADERS.join(","));
    expect(lines.length).toBe(6); // header + 5 example rows
    expect(template).toContain("base,");
    expect(template).toContain("charge,");
    expect(template).toContain("quantity,");
  });
});

describe("Phase 9 — CSV parsing (RFC 4180)", () => {
  it("parses quoted cells with escaped quotes", () => {
    expect(parseCsvLine('a,"b,c","d""e"')).toEqual(["a", "b,c", 'd"e']);
  });

  it("parses a fully valid file with no errors", () => {
    const result = parsePricingCsv(VALID_CSV, fields, "MYR");
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.rules).toHaveLength(7);
    expect(result.rules[0].amount).toBe(8000); // RM80.00 → minor units
    expect(result.rules[1].conditions[0].value2).toBe("1500");
  });

  it("tolerates a UTF-8 BOM", () => {
    const result = parsePricingCsv("\uFEFF" + VALID_CSV, fields, "MYR");
    expect(result.ok).toBe(true);
  });

  it("rejects missing required headers", () => {
    const bad = "rule_type,rule_name,price_amount\nbase,Test,10.00";
    const result = parsePricingCsv(bad, fields, "MYR");
    expect(result.ok).toBe(false);
    expect(result.errors[0].message).toContain("Missing required column");
  });

  it("rejects invalid prices with row and column", () => {
    const bad = VALID_CSV.replace("80.00", "eighty");
    const result = parsePricingCsv(bad, fields, "MYR");
    expect(result.ok).toBe(false);
    expect(result.errors[0].row).toBe(2);
    expect(result.errors[0].column).toBe("price_amount");
  });

  it("rejects unknown form field IDs", () => {
    const bad = VALID_CSV.replace("field_size", "field_nope");
    const result = parsePricingCsv(bad, fields, "MYR");
    expect(result.ok).toBe(false);
    expect(result.errors[0].column).toBe("field_id");
    expect(result.errors[0].message).toContain("Unknown form field");
  });

  it("rejects invalid operators and type-inappropriate operators", () => {
    const badOp = VALID_CSV.replace(",lt,", ",zzz,");
    expect(parsePricingCsv(badOp, fields, "MYR").errors[0].column).toBe("operator");

    // contains on a number field is invalid.
    const typeMismatch = VALID_CSV.replace(
      "charge,Deep Cleaning,field_deep,contains,Deep Cleaning,,50.00,,,true",
      "charge,Size check,field_size,contains,800,,50.00,,,true"
    );
    expect(parsePricingCsv(typeMismatch, fields, "MYR").errors[0].column).toBe("operator");
  });

  it("rejects duplicate rule names within a type", () => {
    const dup = [
      CSV_HEADERS.join(","),
      "base,A,field_size,lt,800,,80.00,,,true",
      "base,a,field_size,gt,1500,,180.00,,,true", // same name, different case
    ].join("\r\n");
    const result = parsePricingCsv(dup, fields, "MYR");
    expect(result.ok).toBe(false);
    expect(result.errors[0].message).toContain("Duplicate rule name");
  });

  it("rejects formula injection cells", () => {
    const evil = [
      CSV_HEADERS.join(","),
      "=SUM(A1:A9),Evil,field_size,lt,800,,80.00,,,true",
    ].join("\r\n");
    const result = parsePricingCsv(evil, fields, "MYR");
    expect(result.ok).toBe(false);
    expect(result.errors[0].message).toContain("must not start with");
  });

  it("rejects negative-looking price cells (injection guard)", () => {
    const evil = [
      CSV_HEADERS.join(","),
      "base,Negative,field_size,lt,800,,-80.00,,,true",
    ].join("\r\n");
    const result = parsePricingCsv(evil, fields, "MYR");
    expect(result.ok).toBe(false);
  });

  it("enforces row and size limits", () => {
    const many = [CSV_HEADERS.join(",")];
    for (let i = 0; i < 505; i++) many.push(`base,R${i},field_size,lt,800,,1.00,,,true`);
    const result = parsePricingCsv(many.join("\r\n"), fields, "MYR");
    expect(result.ok).toBe(false);
    expect(result.errors[0].message).toContain("Too many rows");

    const big = "x".repeat(CSV_MAX_BYTES + 1);
    expect(parsePricingCsv(big, fields, "MYR").errors[0].message).toContain("too large");
  });

  it("rejects tier sets that do not start at 1 or overlap", () => {
    const noOne = [
      CSV_HEADERS.join(","),
      "quantity,Q,,,,,20.00,2,per_unit,true",
      "quantity,Q,,,,,18.00,5,per_unit,true",
    ].join("\r\n");
    const result = parsePricingCsv(noOne, fields, "MYR");
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.message.includes("start at 1"))).toBe(true);

    // Band-style tiers (1–5, 6–10, 11+) — the spec's own example — are valid.
    expect(parsePricingCsv(VALID_CSV, fields, "MYR").ok).toBe(true);

    const overlap = [
      CSV_HEADERS.join(","),
      "quantity,Q,,,,,20.00,1,per_unit,true",
      "quantity,Q,,,,,18.00,3,per_unit,true",
      "quantity,Q,,,,,15.00,3,per_unit,true", // duplicate start
    ].join("\r\n");
    expect(parsePricingCsv(overlap, fields, "MYR").errors.some((e) => e.message.includes("start at quantity 3"))).toBe(true);
  });
});

describe("Phase 9 — CSV rules → config", () => {
  it("converts valid rules into a dynamic config with CSV rule IDs", () => {
    const parsed = parsePricingCsv(VALID_CSV, fields, "MYR");
    expect(parsed.ok).toBe(true);
    const converted = csvRulesToConfig(parsed.rules, "MYR");
    expect(converted.ok).toBe(true);
    if (converted.ok) {
      expect(converted.config.mode).toBe("dynamic");
      expect(converted.config.baseRules).toHaveLength(2);
      expect(converted.config.charges).toHaveLength(2);
      expect(converted.config.quantity?.tiers).toHaveLength(3);
      expect(converted.config.quantity?.tiers[1].minQuantity).toBe(6);
      expect(converted.config.baseRules![0].ruleId).toMatch(/^rule_csv_base_/);
    }
  });

  it("refuses a ruleset with no base and no quantity rules", () => {
    const onlyCharges = [
      CSV_HEADERS.join(","),
      "charge,Only,field_deep,contains,Deep Cleaning,,50.00,,,true",
    ].join("\r\n");
    const parsed = parsePricingCsv(onlyCharges, fields, "MYR");
    expect(parsed.ok).toBe(true); // valid CSV...
    const converted = csvRulesToConfig(parsed.rules, "MYR");
    expect(converted.ok).toBe(false); // ...but unusable as a config
  });
});
