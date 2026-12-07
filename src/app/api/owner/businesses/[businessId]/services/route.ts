import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonOk, jsonError } from "@/server/auth-errors";
import { mapBusinessError } from "@/server/business-api";
import { requireOwner } from "@/server/guards";
import { validateCsrf } from "@/server/csrf";
import {
  serviceActionSchema,
  listServices,
  createService,
  updateService,
  setServiceStatus,
  reorderServices,
  saveServiceForm,
  getService,
  ServiceError,
} from "@/server/services";
import { getServicePricing, saveServicePricing, PricingError } from "@/server/pricing";
import { calculatePrice } from "@/lib/pricing/calculate";
import { parsePricingCsv, csvRulesToConfig, CSV_MAX_BYTES } from "@/lib/pricing/csv";
import { DEFAULT_CURRENCY } from "@/types/pricing";

/**
 * Service management API (Phase 8), scoped to one business:
 *   GET  → list all services (owner-facing, ordered)
 *   POST → single action endpoint with a discriminated `action` field:
 *            create | update | set-status | reorder | save-form
 *          Phase 9 pricing actions:
 *            save-pricing | preview-price
 *
 * All mutations are CSRF-protected; the owner UID always comes from the
 * verified session, never the body. Services live under
 * businesses/{businessId}/services — authorisation is enforced in server
 * code via requireBusinessMembership (Firestore rules deny client access).
 */

const previewPriceSchema = z.object({
  action: z.literal("preview-price"),
  serviceId: z.string().min(1),
  /** Sample answers keyed by Phase 8 fieldId (owner pricing simulation). */
  answers: z.record(z.string(), z.union([z.string(), z.number(), z.array(z.string())])),
  quantity: z.number().int().min(1).max(1_000_000).optional(),
});

const savePricingActionSchema = z.object({
  action: z.literal("save-pricing"),
  serviceId: z.string().min(1),
  config: z.unknown(),
});

const previewCsvActionSchema = z.object({
  action: z.literal("preview-csv"),
  serviceId: z.string().min(1),
  /** Raw CSV file content (bounded server-side; parsed, never executed). */
  csv: z.string().max(CSV_MAX_BYTES + 1024),
});

const importCsvActionSchema = z.object({
  action: z.literal("import-csv"),
  serviceId: z.string().min(1),
  csv: z.string().max(CSV_MAX_BYTES + 1024),
});

/** Phase 9 actions travel on the same endpoint; parsed only when the body
 *  does not match any Phase 8 serviceActionSchema variant. */
const pricingActionSchema = z.discriminatedUnion("action", [
  previewPriceSchema,
  savePricingActionSchema,
  previewCsvActionSchema,
  importCsvActionSchema,
]);
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  try {
    const { ownerUid } = await requireOwner();
    const { businessId } = await params;
    const services = await listServices(ownerUid, businessId);
    return jsonOk({ services });
  } catch (error) {
    return mapBusinessError(error, "services-get");
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  try {
    validateCsrf(request);
    const { ownerUid } = await requireOwner();
    const { businessId } = await params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError("Invalid request.", 400);
    }

    // Phase 9 pricing actions first (discriminated by "action"); fall back
    // to the Phase 8 service action union otherwise.
    const pricingParsed = pricingActionSchema.safeParse(body);
    if (pricingParsed.success && pricingParsed.data) {
      const pricingAction = pricingParsed.data;
      if (pricingAction.action === "save-pricing") {
        const result = await saveServicePricing(ownerUid, businessId, pricingAction.serviceId, pricingAction.config);
        return jsonOk({ versionId: result.versionId, versionNumber: result.versionNumber, config: result.config });
      }

      if (pricingAction.action === "preview-csv" || pricingAction.action === "import-csv") {
        // Both actions parse the CSV against the service's CURRENT form.
        // preview-csv performs ZERO database writes; import-csv additionally
        // persists a new immutable pricing version after re-validation.
        const csvAction = pricingAction;
        const service = await getService(ownerUid, businessId, csvAction.serviceId);
        const pricing = await getServicePricing(ownerUid, businessId, csvAction.serviceId);
        const currency = pricing.config?.currency ?? DEFAULT_CURRENCY;

        let parsed;
        try {
          parsed = parsePricingCsv(csvAction.csv, service.formFields, currency);
        } catch {
          return jsonError("The CSV file could not be read.", 400);
        }

        if (!parsed.ok) {
          return jsonError("The CSV file has errors — nothing was imported.", 422, parsed.errors);
        }

        const converted = csvRulesToConfig(parsed.rules, currency);
        if (!converted.ok) {
          return jsonError(converted.error, 422);
        }

        const summary = {
          totalRows: parsed.rules.length,
          baseRules: parsed.rules.filter((r) => r.ruleType === "base").length,
          charges: parsed.rules.filter((r) => r.ruleType === "charge").length,
          quantityTiers: parsed.rules.filter((r) => r.ruleType === "quantity").length,
          currency,
        };

        if (csvAction.action === "preview-csv") {
          // NO writes: return the parsed ruleset for owner review.
          return jsonOk({ preview: { summary, config: converted.config } });
        }

        // import-csv: persist as a NEW immutable version (previous pricing
        // preserved); failure leaves the previous configuration untouched.
        const result = await saveServicePricing(ownerUid, businessId, csvAction.serviceId, converted.config);
        return jsonOk({
          imported: { ...summary, versionId: result.versionId, versionNumber: result.versionNumber },
          config: result.config,
        });
      }

      // preview-price: server-authoritative simulation with the SAVED config.
      const service = await getService(ownerUid, businessId, pricingAction.serviceId);
      const pricing = await getServicePricing(ownerUid, businessId, pricingAction.serviceId);
      if (!pricing.config) {
        return jsonError("No pricing is configured for this service yet.", 409);
      }
      const calculation = calculatePrice({
        config: pricing.config,
        fields: service.formFields,
        answers: pricingAction.answers,
        quantity: pricingAction.quantity,
        pricingVersionId: pricing.pricingVersionId ?? undefined,
      });
      if (!calculation.ok) {
        return jsonError(calculation.error?.message ?? "The price could not be calculated.", 422);
      }
      return jsonOk({ calculation });
    }

    const parsed = serviceActionSchema.safeParse(body);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return jsonError(
        first?.message ?? "Invalid request. Check the form and try again.",
        400
      );
    }
    const action = parsed.data;

    switch (action.action) {
      case "create": {
        const service = await createService(ownerUid, businessId, action);
        return jsonOk({ service });
      }
      case "update": {
        const serviceId = (body as { serviceId?: string }).serviceId;
        if (!serviceId) return jsonError("Missing service reference.", 400);
        const service = await updateService(ownerUid, businessId, serviceId, action);
        return jsonOk({ service });
      }
      case "set-status": {
        const serviceId = (body as { serviceId?: string }).serviceId;
        if (!serviceId) return jsonError("Missing service reference.", 400);
        const service = await setServiceStatus(ownerUid, businessId, serviceId, action.status);
        return jsonOk({ service });
      }
      case "reorder": {
        await reorderServices(ownerUid, businessId, action.serviceIds);
        const services = await listServices(ownerUid, businessId);
        return jsonOk({ services });
      }
      case "save-form": {
        const serviceId = (body as { serviceId?: string }).serviceId;
        if (!serviceId) return jsonError("Missing service reference.", 400);
        const result = await saveServiceForm(ownerUid, businessId, serviceId, action.fields, {
          formTitle: action.formTitle,
          formDescription: action.formDescription,
          formSubmitLabel: action.formSubmitLabel,
        });
        return jsonOk({ service: result.service, versionId: result.versionId });
      }
    }
  } catch (error) {
    if (error instanceof ServiceError) {
      return jsonError(error.message, error.status);
    }
    if (error instanceof PricingError) {
      return jsonError(error.message, error.status);
    }
    return mapBusinessError(error, "services-post");
  }
}
