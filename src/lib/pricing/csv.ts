/**
 * Phase 9 CSV import module — pure functions (no I/O, no server-only).
 *
 * CSV SCHEMA (documented for owners; the template generator below matches):
 *
 *   rule_type       Required. base | charge | quantity
 *   rule_name       Required. Human-readable name (max 120 chars).
 *   field_id        Form field the condition references (Phase 8 stable ID).
 *                   Blank for unconditional rules (e.g. default base price,
 *                   quantity tiers use their own columns).
 *   operator        One of: equals, not_equals, contains, not_contains,
 *                   gt, lt, between, before, on, after,
 *                   is_answered, is_not_answered
 *   comparison_value  Value compared against the customer's answer.
 *   maximum_value   Only for operator "between" (upper bound).
 *   price_amount    Required. Decimal price in the service currency, e.g.
 *                   "80.00". Converted to integer minor units.
 *   tier_min_qty    quantity rules only: inclusive lower quantity bound.
 *                   The first tier must be 1; tiers must be contiguous.
 *   quantity_mode   quantity rules only: per_unit | total
 *   is_active       Optional. true | false (default true).
 *
 * Rows are grouped by rule_type; each non-quantity row is one rule with ONE
 * condition. Multiple conditions on one rule are configured in the UI, not
 * the CSV (kept simple for ordinary owners).
 *
 * SECURITY: cells are checked for spreadsheet formula injection (=, +, -,
 * @, tab, CR at cell start are rejected), control characters are stripped,
 * and size/row limits are enforced.
 */

import { parseMoneyToMinorUnits, currencyInfo } from "@/lib/pricing/calculate";
import {
  OPERATORS_BY_FIELD_TYPE,
  type CurrencyCode,
  type PricingConfig,
  type PricingCondition,
} from "@/types/pricing";
import type { ServiceFormField } from "@/types/services";

/* ── Limits ──────────────────────────────────────────────────────── */

export const CSV_MAX_BYTES = 256 * 1024; // 256 KB
export const CSV_MAX_ROWS = 500;
export const CSV_MAX_CELL_LENGTH = 300;

export const CSV_HEADERS = [
  "rule_type",
  "rule_name",
  "field_id",
  "operator",
  "comparison_value",
  "maximum_value",
  "price_amount",
  "tier_min_qty",
  "quantity_mode",
  "is_active",
] as const;

/* ── Template generation ─────────────────────────────────────────── */

/** Downloadable template with headers, one example row per rule type. */
export function generateCsvTemplate(fieldExamples: { fieldId: string; label: string }[]): string {
  const lines: string[] = [CSV_HEADERS.join(",")];
  const exampleField = fieldExamples[0]?.fieldId ?? "field_xxxxxxxx";
  lines.push(`base,Below 800 sqft,${exampleField},lt,800,,80.00,,,true`);
  lines.push(`charge,Deep Cleaning surcharge,${fieldExamples[1]?.fieldId ?? "field_yyyyyyyy"},contains,Deep Cleaning,,50.00,,,true`);
  lines.push("quantity,Volume pricing,,,,,20.00,1,per_unit,true");
  lines.push("quantity,Volume pricing,,,,,18.00,6,per_unit,true");
  lines.push("quantity,Volume pricing,,,,,15.00,11,per_unit,true");
  return lines.join("\r\n") + "\r\n";
}

/* ── Parsing ─────────────────────────────────────────────────────── */

/** RFC 4180-style single CSV record parser (quotes, escaped quotes). */
export function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells.map((c) => c.trim());
}

export interface CsvRowError {
  row: number;
  column: string;
  message: string;
}

export interface ParsedCsvRule {
  ruleType: "base" | "charge" | "quantity";
  name: string;
  active: boolean;
  conditions: PricingCondition[];
  amount: number;
  /** Quantity rule fields. */
  tierMinQuantity?: number;
  quantityMode?: "per_unit" | "total";
}

export interface CsvParseResult {
  ok: boolean;
  errors: CsvRowError[];
  rules: ParsedCsvRule[];
  currency: CurrencyCode | null;
}

/** Formula-injection guard: reject cells that begin like a spreadsheet formula. */
function isFormulaInjection(cell: string): boolean {
  return cell !== "" && /^[=+\-@\t\r]/.test(cell);
}

/** Strip control characters (except LF) — matches the safeText philosophy. */
function cleanCell(cell: string): string {
  return cell.replace(/[\u0000-\u0009\u000B\u000C\u000E-\u001F]/g, "");
}

/**
 * Parse and validate a CSV pricing document. PURE: no writes anywhere.
 * `fields` is the service's current saved form (validates field IDs and
 * operator/field-type compatibility). `currency` drives decimal parsing.
 */
export function parsePricingCsv(
  csvText: string,
  fields: ServiceFormField[],
  currency: CurrencyCode
): CsvParseResult {
  const errors: CsvRowError[] = [];
  const rules: ParsedCsvRule[] = [];

  if (typeof csvText !== "string" || csvText.length === 0) {
    return { ok: false, errors: [{ row: 0, column: "file", message: "The file is empty." }], rules: [], currency: null };
  }
  // UTF-8 BOM tolerated; size limit enforced on the raw text.
  const text = csvText.replace(/^\uFEFF/, "");
  if (text.length > CSV_MAX_BYTES) {
    return { ok: false, errors: [{ row: 0, column: "file", message: `The file is too large (max ${CSV_MAX_BYTES / 1024} KB).` }], rules: [], currency: null };
  }

  const lines = text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== "");
  if (lines.length > CSV_MAX_ROWS + 1) {
    return { ok: false, errors: [{ row: 0, column: "file", message: `Too many rows (max ${CSV_MAX_ROWS}).` }], rules: [], currency: null };
  }
  if (lines.length === 0) {
    return { ok: false, errors: [{ row: 0, column: "file", message: "The file is empty." }], rules: [], currency: null };
  }

  const headerCells = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const missing = CSV_HEADERS.filter((h) => !headerCells.includes(h));
  if (missing.length > 0) {
    return {
      ok: false,
      errors: [{ row: 1, column: "header", message: `Missing required column(s): ${missing.join(", ")}.` }],
      rules: [],
      currency: null,
    };
  }
  const columnIndexOf: Record<string, number> = {};
  for (const header of CSV_HEADERS) {
    columnIndexOf[header] = headerCells.indexOf(header);
  }

  const decimalDigits = currencyInfo(currency).decimalDigits;
  const operators = new Set<string>(Object.values(OPERATORS_BY_FIELD_TYPE).flat());
  void decimalDigits;

  for (let i = 1; i < lines.length; i++) {
    const rowNumber = i + 1;
    const cells = parseCsvLine(lines[i]).map(cleanCell);

    for (let c = 0; c < cells.length; c++) {
      if (isFormulaInjection(cells[c])) {
        errors.push({ row: rowNumber, column: headerCells[c] ?? `col ${c + 1}`, message: "Cells must not start with =, +, -, @ or a tab." });
      }
      if (cells[c].length > CSV_MAX_CELL_LENGTH) {
        errors.push({ row: rowNumber, column: headerCells[c] ?? `col ${c + 1}`, message: `Cell is too long (max ${CSV_MAX_CELL_LENGTH} characters).` });
      }
    }
    if (errors.some((e) => e.row === rowNumber)) continue;

    const cell = (name: string): string => {
      const idx = columnIndexOf[name];
      return idx >= 0 && idx < cells.length ? cells[idx] : "";
    };

    const ruleType = cell("rule_type").toLowerCase();
    if (!["base", "charge", "quantity"].includes(ruleType)) {
      errors.push({ row: rowNumber, column: "rule_type", message: `Unknown rule type "${cell("rule_type")}". Use base, charge or quantity.` });
      continue;
    }

    const name = cell("rule_name");
    if (!name) {
      errors.push({ row: rowNumber, column: "rule_name", message: "Every rule needs a name." });
      continue;
    }

    const priceText = cell("price_amount");
    const amount = parseMoneyToMinorUnits(priceText, currency);
    if (amount === null) {
      errors.push({ row: rowNumber, column: "price_amount", message: `"${priceText}" is not a valid price (use a plain decimal like 80.00).` });
      continue;
    }

    const activeText = cell("is_active").toLowerCase();
    const active = activeText === "" ? true : activeText === "true";

    if (ruleType === "quantity") {
      const minQty = Number(cell("tier_min_qty"));
      if (!Number.isInteger(minQty) || minQty < 1) {
        errors.push({ row: rowNumber, column: "tier_min_qty", message: "Tier quantity must be a whole number of 1 or more." });
        continue;
      }
      const mode = cell("quantity_mode").toLowerCase();
      if (mode !== "per_unit" && mode !== "total") {
        errors.push({ row: rowNumber, column: "quantity_mode", message: `Quantity mode must be per_unit or total (got "${cell("quantity_mode")}").` });
        continue;
      }
      rules.push({
        ruleType: "quantity",
        name,
        active,
        conditions: [],
        amount,
        tierMinQuantity: minQty,
        quantityMode: mode as "per_unit" | "total",
      });
      continue;
    }

    // base / charge: one condition per row.
    const fieldId = cell("field_id");
    const operator = cell("operator").toLowerCase();
    let conditions: PricingCondition[] = [];
    if (fieldId || operator) {
      const field = fields.find((f) => f.fieldId === fieldId);
      if (!field) {
        errors.push({ row: rowNumber, column: "field_id", message: `Unknown form field "${fieldId}". Use the field IDs shown in the pricing editor.` });
        continue;
      }
      if (!operators.has(operator)) {
        errors.push({ row: rowNumber, column: "operator", message: `Unknown operator "${cell("operator")}".` });
        continue;
      }
      const allowed = OPERATORS_BY_FIELD_TYPE[field.type] ?? [];
      if (!allowed.includes(operator as never)) {
        errors.push({ row: rowNumber, column: "operator", message: `Operator "${operator}" cannot be used with a ${field.type} field.` });
        continue;
      }
      const isPresence = operator === "is_answered" || operator === "is_not_answered";
      const comparisonValue = cell("comparison_value");
      if (!isPresence && !comparisonValue) {
        errors.push({ row: rowNumber, column: "comparison_value", message: "Provide a comparison value for this operator." });
        continue;
      }
      const condition: PricingCondition = {
        fieldId,
        operator: operator as PricingCondition["operator"],
      };
      if (!isPresence) condition.value = comparisonValue;
      if (operator === "between") {
        const maxValue = cell("maximum_value");
        if (!maxValue) {
          errors.push({ row: rowNumber, column: "maximum_value", message: "The between operator needs a maximum value." });
          continue;
        }
        condition.value2 = maxValue;
      }
      conditions = [condition];
    }

    rules.push({
      ruleType: ruleType as "base" | "charge",
      name,
      active,
      conditions,
      amount,
    });
  }

  // Cross-row validations: duplicate rule names within a type, tier shape.
  const seenNames = new Set<string>();
  for (const rule of rules) {
    if (rule.ruleType === "quantity") continue;
    const key = `${rule.ruleType}:${rule.name.toLowerCase()}`;
    if (seenNames.has(key)) {
      errors.push({ row: 0, column: "rule_name", message: `Duplicate rule name "${rule.name}" for ${rule.ruleType} rules.` });
    }
    seenNames.add(key);
  }
  const quantityRules = rules.filter((r) => r.ruleType === "quantity");
  if (quantityRules.length > 0) {
    if (new Set(quantityRules.map((r) => r.quantityMode)).size > 1) {
      errors.push({ row: 0, column: "quantity_mode", message: "All quantity rows must use the same quantity mode." });
    }
    if (new Set(quantityRules.map((r) => r.name)).size > 1) {
      errors.push({ row: 0, column: "rule_name", message: "All quantity tier rows must share one rule name." });
    }
    const tiers = quantityRules.map((r) => r.tierMinQuantity!).sort((a, b) => a - b);
    if (tiers[0] !== 1) {
      errors.push({ row: 0, column: "tier_min_qty", message: "The first quantity tier must start at 1." });
    }
    for (let i = 1; i < tiers.length; i++) {
      if (tiers[i] <= tiers[i - 1]) {
        errors.push({ row: 0, column: "tier_min_qty", message: `Two tiers start at quantity ${tiers[i]}.` });
      }
    }
  }

  return { ok: errors.length === 0, errors, rules, currency };
}

/**
 * Convert parsed CSV rules into a PricingConfig. Validates that a dynamic
 * config has at least one base rule or quantity rule.
 */
export function csvRulesToConfig(
  rules: ParsedCsvRule[],
  currency: CurrencyCode
): { ok: true; config: PricingConfig } | { ok: false; error: string } {
  const base = rules.filter((r) => r.ruleType === "base");
  const charges = rules.filter((r) => r.ruleType === "charge");
  const quantity = rules.filter((r) => r.ruleType === "quantity");

  if (base.length === 0 && quantity.length === 0) {
    return { ok: false, error: "The file needs at least one base pricing rule or quantity rule." };
  }

  const config: PricingConfig = { mode: "dynamic", currency };
  if (base.length > 0) {
    config.baseRules = base.map((r, i) => ({
      ruleId: `rule_csv_base_${i + 1}`,
      name: r.name,
      active: r.active,
      conditions: r.conditions,
      amount: r.amount,
    }));
  }
  if (charges.length > 0) {
    config.charges = charges.map((r, i) => ({
      ruleId: `rule_csv_charge_${i + 1}`,
      name: r.name,
      active: r.active,
      conditions: r.conditions,
      amount: r.amount,
    }));
  }
  if (quantity.length > 0) {
    const sorted = [...quantity].sort((a, b) => a.tierMinQuantity! - b.tierMinQuantity!);
    config.quantity = {
      ruleId: "rule_csv_quantity_1",
      name: sorted[0].name,
      active: sorted.some((r) => r.active),
      mode: sorted[0].quantityMode!,
      tiers: sorted.map((r) => ({ minQuantity: r.tierMinQuantity!, amount: r.amount })),
    };
  }
  return { ok: true, config };
}
