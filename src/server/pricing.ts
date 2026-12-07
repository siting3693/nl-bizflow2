import "server-only";
import { randomBytes } from "crypto";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireBusinessMembership } from "@/server/business";
import { getService } from "@/server/services";
import {
  SUPPORTED_CURRENCIES,
  DEFAULT_CURRENCY,
  OPERATORS_BY_FIELD_TYPE,
  type CurrencyCode,
  type PricingConfig,
  type PricingVersion,
  type PricingVersionId,
} from "@/types/pricing";

/**
 * Server-side service pricing (Phase 9).
 *
 * Storage:
 *   businesses/{businessId}/services/{serviceId}/pricingVersions/{versionId}
 *   (immutable) + the service document's pricingVersionId / currency
 *   pointer. Mirrors the Phase 8 form-versioning pattern exactly.
 *
 * Every operation re-verifies membership via requireBusinessMembership and
 * that the service belongs to the business. Admin SDK writes are the only
 * write path; Firestore rules stay default-deny.
 */

/* ── Limits ──────────────────────────────────────────────────────── */

const MAX_BASE_RULES = 20;
const MAX_CHARGES = 20;
const MAX_TIERS = 20;
const MAX_CONDITIONS_PER_RULE = 10;
const MAX_AMOUNT_MINOR_UNITS = 10 ** 12; // e.g. RM 10 trillion — sane cap

/* ── Validation schemas ──────────────────────────────────────────── */

const CURRENCY_CODES = Object.keys(SUPPORTED_CURRENCIES) as [CurrencyCode, ...CurrencyCode[]];

const minorUnits = z
  .number({ message: "Enter a valid price." })
  .int("Monetary amounts must not have sub-minor-unit precision.")
  .min(0, "Prices must be zero or more.")
  .max(MAX_AMOUNT_MINOR_UNITS, "The price is too large.");

const conditionSchema = z.object({
  fieldId: z.string().min(1).max(64),
  operator: z.enum([
    "equals", "not_equals", "contains", "not_contains",
    "gt", "lt", "between", "before", "on", "after",
    "is_answered", "is_not_answered",
  ]),
  value: z.string().max(300).optional(),
  value2: z.string().max(300).optional(),
});

const baseRuleSchema = z.object({
  ruleId: z.string().max(40).optional(),
  name: z.string().trim().min(1, "Give the rule a name.").max(120),
  active: z.boolean(),
  conditions: z.array(conditionSchema).max(MAX_CONDITIONS_PER_RULE),
  amount: minorUnits,
});

const chargeSchema = baseRuleSchema;

const quantitySchema = z.object({
  ruleId: z.string().max(40).optional(),
  name: z.string().trim().min(1, "Give the rule a name.").max(120),
  active: z.boolean(),
  mode: z.enum(["per_unit", "total"]),
  tiers: z
    .array(
      z.object({
        minQuantity: z.number().int().min(1).max(1_000_000),
        amount: minorUnits,
      })
    )
    .min(1, "Add at least one quantity tier.")
    .max(MAX_TIERS),
});

export const pricingConfigSchema = z
  .object({
    mode: z.enum(["fixed", "starting", "dynamic", "quote"]),
    currency: z.enum(CURRENCY_CODES).default(DEFAULT_CURRENCY),
    fixedAmount: minorUnits.optional(),
    baseRules: z.array(baseRuleSchema).max(MAX_BASE_RULES).optional(),
    charges: z.array(chargeSchema).max(MAX_CHARGES).optional(),
    quantity: quantitySchema.nullable().optional(),
  })
  .superRefine((config, ctx) => {
    if ((config.mode === "fixed" || config.mode === "starting") && config.fixedAmount === undefined) {
      ctx.addIssue({ code: "custom", path: ["fixedAmount"], message: "Enter a price for this pricing mode." });
    }
    if (config.mode === "fixed" || config.mode === "starting") {
      // Fixed/starting modes ignore dynamic rules — strip them server-side
      // rather than rejecting (mode switch must not lose saved drafts).
      return;
    }
    if (config.mode === "dynamic") {
      if ((config.baseRules ?? []).length === 0 && !config.quantity?.active) {
        ctx.addIssue({
          code: "custom",
          path: ["baseRules"],
          message: "Dynamic pricing needs at least one base pricing rule or an active quantity rule.",
        });
      }
    }
    if (config.quantity && config.quantity.tiers.length > 0) {
      const tiers = [...config.quantity.tiers].sort((a, b) => a.minQuantity - b.minQuantity);
      if (tiers[0].minQuantity !== 1) {
        ctx.addIssue({ code: "custom", path: ["quantity", "tiers"], message: "The first tier must start at quantity 1." });
      }
      for (let i = 1; i < tiers.length; i++) {
        // Tiers are bands: each covers its min up to the next tier's min - 1,
        // so gaps between starting points are fine; equal starts are overlaps.
        if (tiers[i].minQuantity <= tiers[i - 1].minQuantity) {
          ctx.addIssue({ code: "custom", path: ["quantity", "tiers"], message: "Two tiers have the same starting quantity." });
        }
      }
    }
  });

export type PricingConfigInput = z.infer<typeof pricingConfigSchema>;

/* ── Errors ──────────────────────────────────────────────────────── */

export class PricingError extends Error {
  constructor(
    message: string,
    public readonly status: number = 400
  ) {
    super(message);
  }
}

/* ── Helpers ─────────────────────────────────────────────────────── */

function pricingVersionsRef(businessId: string, serviceId: string) {
  return getAdminDb()
    .collection("businesses")
    .doc(businessId)
    .collection("services")
    .doc(serviceId)
    .collection("pricingVersions");
}

function serviceRef(businessId: string, serviceId: string) {
  return getAdminDb().collection("businesses").doc(businessId).collection("services").doc(serviceId);
}

function newRuleId(): string {
  return `rule_${randomBytes(6).toString("base64url")}`;
}

/**
 * Validate pricing conditions against the service's CURRENT saved form:
 * every referenced fieldId must exist and the operator must be legal for
 * that field type. Returns normalised conditions with stable rule IDs.
 */
function validateConditionsAgainstForm(
  conditions: z.infer<typeof conditionSchema>[],
  formFields: { fieldId: string; type: string }[]
): z.infer<typeof conditionSchema>[] {
  for (const condition of conditions) {
    const field = formFields.find((f) => f.fieldId === condition.fieldId);
    if (!field) {
      throw new PricingError(
        `A condition references a form field that does not exist (${condition.fieldId}). Save the request form first, then rebuild pricing rules.`,
        400
      );
    }
    const allowed = OPERATORS_BY_FIELD_TYPE[field.type] ?? [];
    if (!allowed.includes(condition.operator)) {
      throw new PricingError(
        `The operator "${condition.operator}" cannot be used with a ${field.type} field.`,
        400
      );
    }
    if (condition.operator !== "is_answered" && condition.operator !== "is_not_answered" && !condition.value?.trim()) {
      throw new PricingError("Provide a comparison value for every condition.", 400);
    }
  }
  return conditions;
}

function assignRuleIds<T extends { ruleId?: string; conditions: z.infer<typeof conditionSchema>[] }>(
  rules: T[],
  formFields: { fieldId: string; type: string }[]
): (T & { ruleId: string })[] {
  const seen = new Set<string>();
  return rules.map((rule) => {
    let ruleId: string;
    if (rule.ruleId && /^rule_[A-Za-z0-9_-]{4,36}$/.test(rule.ruleId)) {
      if (seen.has(rule.ruleId)) {
        throw new PricingError("Duplicate rule identifier. Refresh and try again.", 400);
      }
      ruleId = rule.ruleId;
    } else {
      ruleId = newRuleId();
    }
    seen.add(ruleId);
    return { ...rule, ruleId, conditions: validateConditionsAgainstForm(rule.conditions, formFields) };
  });
}

/**
 * Normalise a validated config into its stored shape: stable rule IDs,
 * conditions checked against the live form, dynamic rules stripped for
 * fixed/starting/quote modes (kept in the version for reference but the
 * engine only reads mode-specific fields; simpler: strip entirely — the
 * UI keeps its own draft state and previous versions remain queryable).
 */
function normaliseConfig(
  parsed: PricingConfigInput,
  formFields: { fieldId: string; type: string }[]
): PricingConfig {
  const config: PricingConfig = {
    mode: parsed.mode,
    currency: parsed.currency ?? DEFAULT_CURRENCY,
  };

  if (parsed.fixedAmount !== undefined) config.fixedAmount = parsed.fixedAmount;

  if (parsed.mode === "dynamic") {
    if (parsed.baseRules && parsed.baseRules.length > 0) {
      config.baseRules = assignRuleIds(parsed.baseRules, formFields).map((r) => ({
        ruleId: r.ruleId,
        name: r.name,
        active: r.active,
        conditions: r.conditions,
        amount: r.amount,
      }));
    }
    if (parsed.charges && parsed.charges.length > 0) {
      config.charges = assignRuleIds(parsed.charges, formFields).map((r) => ({
        ruleId: r.ruleId,
        name: r.name,
        active: r.active,
        conditions: r.conditions,
        amount: r.amount,
      }));
    }
    if (parsed.quantity) {
      const ruleId =
        parsed.quantity.ruleId && /^rule_[A-Za-z0-9_-]{4,36}$/.test(parsed.quantity.ruleId)
          ? parsed.quantity.ruleId
          : newRuleId();
      config.quantity = {
        ruleId,
        name: parsed.quantity.name,
        active: parsed.quantity.active,
        mode: parsed.quantity.mode,
        tiers: [...parsed.quantity.tiers].sort((a, b) => a.minQuantity - b.minQuantity),
      };
    }
  }
  return config;
}

/* ── Queries ─────────────────────────────────────────────────────── */

export interface ServicePricingView {
  /** Active pricing config (null when the service has no saved pricing). */
  config: PricingConfig | null;
  pricingVersionId: PricingVersionId | null;
  versionNumber: number | null;
  /** Count of immutable versions kept for this service. */
  versionCount: number;
}

/** Read the service's ACTIVE pricing (owner-facing). */
export async function getServicePricing(
  ownerUid: string,
  businessId: string,
  serviceId: string
): Promise<ServicePricingView> {
  await requireBusinessMembership(ownerUid, businessId);
  const service = await getService(ownerUid, businessId, serviceId); // verifies service exists in this business
  const snapshot = await pricingVersionsRef(businessId, serviceId)
    .orderBy("savedAt", "desc")
    .limit(1)
    .get();
  const active = service.pricingVersionId
    ? await pricingVersionsRef(businessId, serviceId).doc(service.pricingVersionId).get()
    : null;
  const versionDoc = active?.exists ? active : snapshot.docs[0];
  const countSnapshot = await pricingVersionsRef(businessId, serviceId).get();
  if (!versionDoc) {
    return { config: null, pricingVersionId: null, versionNumber: null, versionCount: 0 };
  }
  const version = versionDoc.data() as PricingVersion;
  return {
    config: version.config,
    pricingVersionId: version.versionId,
    versionNumber: version.versionNumber,
    versionCount: countSnapshot.size,
  };
}

/* ── Mutations ───────────────────────────────────────────────────── */

/**
 * Persist a NEW immutable pricing version and move the service pointer in
 * one transaction. The previous version is never modified or deleted —
 * switching pricing modes therefore always preserves prior configurations.
 * The service's currency is stamped on the service document too.
 */
export async function saveServicePricing(
  ownerUid: string,
  businessId: string,
  serviceId: string,
  input: unknown
): Promise<{ versionId: PricingVersionId; versionNumber: number; config: PricingConfig }> {
  await requireBusinessMembership(ownerUid, businessId);
  const service = await getService(ownerUid, businessId, serviceId);

  const parsed = pricingConfigSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new PricingError(
      first?.path?.length
        ? `${first.path.join(".")}: ${first.message}`
        : (first?.message ?? "The pricing configuration is invalid."),
      400
    );
  }

  const config = normaliseConfig(parsed.data, service.formFields);

  const now = Date.now();
  const versionsRef = pricingVersionsRef(businessId, serviceId);
  const versionRef = versionsRef.doc();
  const svcRef = serviceRef(businessId, serviceId);

  const { versionId, versionNumber } = await getAdminDb().runTransaction(async (transaction) => {
    const svcDoc = await transaction.get(svcRef);
    if (!svcDoc.exists) {
      throw new PricingError("This service was not found.", 404);
    }
    // Monotonic version number within the service, computed inside the tx.
    const latest = await transaction.get(versionsRef.orderBy("versionNumber", "desc").limit(1));
    const nextNumber = (latest.docs[0]?.data() as PricingVersion | undefined)?.versionNumber
      ? ((latest.docs[0].data() as PricingVersion).versionNumber + 1)
      : 1;

    transaction.set(versionRef, {
      versionId: versionRef.id,
      serviceId,
      businessId,
      versionNumber: nextNumber,
      config,
      savedAt: now,
      savedBy: ownerUid,
    });
    transaction.update(svcRef, {
      pricingVersionId: versionRef.id,
      currency: config.currency,
      updatedAt: now,
    });
    return { versionId: versionRef.id, versionNumber: nextNumber };
  });

  return { versionId, versionNumber, config };
}
