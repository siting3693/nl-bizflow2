import "server-only";
import { randomBytes } from "crypto";
import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireBusinessMembership } from "@/server/business";
import type {
  FormVersionId,
  ServiceFormField,
  ServiceRecord,
  ServiceStatus,
} from "@/types/services";

/**
 * Server-side service management + dynamic request forms (Phase 8).
 *
 * Storage:
 *   - businesses/{businessId}/services/{serviceId}
 *   - businesses/{businessId}/services/{serviceId}/formVersions/{versionId}
 *
 * Every operation re-verifies session-derived membership via
 * requireBusinessMembership (active owner profile + active membership +
 * active business for mutating operations). Admin SDK writes bypass
 * Firestore rules, so these checks ARE the authorisation boundary.
 *
 * Form versioning: each successful form save writes a NEW immutable
 * formVersions document and moves the service's formVersionId pointer in
 * the SAME transaction — previous definitions are preserved permanently,
 * independently of website publishing.
 */

/* ── Validation ───────────────────────────────────────────────── */

const MAX_SERVICES_PER_BUSINESS = 50;
const MAX_FIELDS_PER_FORM = 30;

/** Plain-text sanitiser: same contract as the website config safeText. */
function safeText(max: number, required = false) {
  return z
    .string()
    .transform((v) =>
      v
        .replace(/<[^>]*>/g, "")
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\t]/g, "")
        .replace(/\r\n/g, "\n")
        .trim()
    )
    .refine((v) => !required || v.length > 0, "This field is required.")
    .refine((v) => v.length <= max, `Must be at most ${max} characters.`);
}

const SERVICE_TYPES = [
  "text",
  "textarea",
  "email",
  "phone",
  "number",
  "date",
  "select",
  "radio",
  "checkbox",
] as const;

const optionText = safeText(100, true);
const optionalText = (max: number) => safeText(max).optional();

/** Text-like types carry length bounds; whitespace inside bounds is allowed. */
const TEXT_LIKE_TYPES = ["text", "textarea", "email", "phone"] as const;

const MIN_TEXT_LENGTH = 0;
const MAX_TEXT_LENGTH = 1000;

/** Optional per-type validation config (all bounds inclusive). */
const validationConfigSchema = {
  minLength: z.number().int().min(MIN_TEXT_LENGTH).max(MAX_TEXT_LENGTH).optional(),
  maxLength: z.number().int().min(1).max(MAX_TEXT_LENGTH).optional(),
  minValue: z.number().optional(),
  maxValue: z.number().optional(),
  numberFormat: z.enum(["integer", "decimal"]).optional(),
  minDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the ISO date format yyyy-mm-dd.")
    .refine((v) => !Number.isNaN(Date.parse(v)), "Enter a valid date.")
    .optional(),
  maxDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the ISO date format yyyy-mm-dd.")
    .refine((v) => !Number.isNaN(Date.parse(v)), "Enter a valid date.")
    .optional(),
};

/**
 * Field schema. fieldId is assigned by the server: the client may omit it
 * (new field) or echo it back (edit); unknown/blank values are replaced.
 * Type-irrelevant validation properties are stripped after parsing.
 */
const fieldBaseSchema = z.object({
  fieldId: z.string().max(40).optional(),
  type: z.enum(SERVICE_TYPES),
  label: safeText(120, true),
  helpText: optionalText(300),
  placeholder: optionalText(120),
  required: z.boolean(),
  minLength: validationConfigSchema.minLength,
  maxLength: validationConfigSchema.maxLength,
  minValue: validationConfigSchema.minValue,
  maxValue: validationConfigSchema.maxValue,
  numberFormat: validationConfigSchema.numberFormat,
  minDate: validationConfigSchema.minDate,
  maxDate: validationConfigSchema.maxDate,
});

const choiceFieldSchema = fieldBaseSchema.extend({
  type: z.enum(["select", "radio", "checkbox"]),
  options: z.array(optionText).min(1, "Provide at least one option.").max(20),
});

const nonChoiceFieldSchema = fieldBaseSchema;

export const serviceFormFieldSchema = z.union([
  choiceFieldSchema,
  nonChoiceFieldSchema,
]);

export const serviceFormSchema = z.object({
  fields: z
    .array(serviceFormFieldSchema)
    .max(MAX_FIELDS_PER_FORM, `A form can have at most ${MAX_FIELDS_PER_FORM} fields.`),
  formTitle: optionalText(120),
  formDescription: optionalText(500),
  formSubmitLabel: optionalText(40),
});

export const serviceCreateSchema = z.object({
  action: z.literal("create"),
  name: safeText(100, true),
  description: safeText(1000),
  summary: optionalText(200),
  category: optionalText(60),
});

export const serviceUpdateSchema = z.object({
  action: z.literal("update"),
  name: safeText(100, true),
  description: safeText(1000),
  summary: optionalText(200),
  category: optionalText(60),
});

export const serviceStatusSchema = z.object({
  action: z.literal("set-status"),
  status: z.enum(["active", "inactive"] as const satisfies readonly ServiceStatus[]),
});

export const serviceReorderSchema = z.object({
  action: z.literal("reorder"),
  serviceIds: z.array(z.string().min(1).max(64)).min(1).max(MAX_SERVICES_PER_BUSINESS),
});

export const serviceSaveFormSchema = z.object({
  action: z.literal("save-form"),
  fields: serviceFormSchema.shape.fields,
  formTitle: optionalText(120),
  formDescription: optionalText(500),
  formSubmitLabel: optionalText(40),
});

export const serviceActionSchema = z.discriminatedUnion("action", [
  serviceCreateSchema,
  serviceUpdateSchema,
  serviceStatusSchema,
  serviceReorderSchema,
  serviceSaveFormSchema,
]);

export type ServiceActionInput = z.infer<typeof serviceActionSchema>;

export class ServiceError extends Error {
  constructor(
    message: string,
    public readonly status: number = 400
  ) {
    super(message);
  }
}

/* ── Helpers ──────────────────────────────────────────────────── */

function servicesRef(businessId: string) {
  return getAdminDb().collection("businesses").doc(businessId).collection("services");
}

function serviceRef(businessId: string, serviceId: string) {
  return servicesRef(businessId).doc(serviceId);
}

function formVersionsRef(businessId: string, serviceId: string) {
  return serviceRef(businessId, serviceId).collection("formVersions");
}

function newFieldId(): string {
  return `field_${randomBytes(6).toString("base64url")}`;
}

/**
 * Normalise client-supplied fields into stored form fields: strip unknown
 * values, strip type-irrelevant validation properties, assign stable
 * server-generated fieldIds (rejecting duplicates and malformed echoes),
 * and guarantee choice fields always carry a de-duplicated options array.
 */
function normaliseFields(input: z.infer<typeof serviceFormSchema>["fields"]): ServiceFormField[] {
  const seenIds = new Set<string>();
  return input.map((field) => {
    let fieldId: string;
    if (field.fieldId && /^field_[A-Za-z0-9_-]{4,36}$/.test(field.fieldId)) {
      if (seenIds.has(field.fieldId)) {
        throw new ServiceError("Duplicate field identifier in the form. Refresh and try again.", 400);
      }
      fieldId = field.fieldId;
    } else {
      fieldId = newFieldId();
    }
    seenIds.add(fieldId);

    const base: ServiceFormField = {
      fieldId,
      type: field.type,
      label: field.label,
      required: field.required,
    };
    if (field.helpText) base.helpText = field.helpText;
    if (field.placeholder) base.placeholder = field.placeholder;
    if (field.type === "select" || field.type === "radio" || field.type === "checkbox") {
      const withOptions = field as z.infer<typeof choiceFieldSchema>;
      const seen = new Set<string>();
      const options: string[] = [];
      for (const option of withOptions.options ?? []) {
        if (!seen.has(option)) {
          seen.add(option);
          options.push(option);
        }
      }
      if (options.length === 0) {
        throw new ServiceError(`The field "${base.label}" needs at least one option.`, 400);
      }
      base.options = options;
    } else if ((TEXT_LIKE_TYPES as readonly string[]).includes(field.type)) {
      if (typeof field.minLength === "number") base.minLength = field.minLength;
      if (typeof field.maxLength === "number") base.maxLength = field.maxLength;
      if (
        base.minLength !== undefined &&
        base.maxLength !== undefined &&
        base.minLength > base.maxLength
      ) {
        throw new ServiceError(
          `The field "${base.label}" has a minimum length above its maximum.`,
          400
        );
      }
    } else if (field.type === "number") {
      if (field.minValue !== undefined) base.minValue = field.minValue;
      if (field.maxValue !== undefined) base.maxValue = field.maxValue;
      if (field.numberFormat) base.numberFormat = field.numberFormat;
      if (
        base.minValue !== undefined &&
        base.maxValue !== undefined &&
        base.minValue > base.maxValue
      ) {
        throw new ServiceError(
          `The field "${base.label}" has a minimum value above its maximum.`,
          400
        );
      }
    } else if (field.type === "date") {
      if (field.minDate) base.minDate = field.minDate;
      if (field.maxDate) base.maxDate = field.maxDate;
      if (
        base.minDate &&
        base.maxDate &&
        Date.parse(base.minDate) > Date.parse(base.maxDate)
      ) {
        throw new ServiceError(
          `The field "${base.label}" has a start date after its end date.`,
          400
        );
      }
    }
    return base;
  });
}

function toRecord(id: string, data: Omit<ServiceRecord, "serviceId">): ServiceRecord {
  return { ...data, serviceId: id };
}

/* ── Queries ──────────────────────────────────────────────────── */

/** All services for a business (owner-facing), ordered by sortOrder then createdAt. */
export async function listServices(ownerUid: string, businessId: string): Promise<ServiceRecord[]> {
  await requireBusinessMembership(ownerUid, businessId);
  const snapshot = await servicesRef(businessId).get();
  const services = snapshot.docs.map((doc) =>
    toRecord(doc.id, doc.data() as Omit<ServiceRecord, "serviceId">)
  );
  services.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
  return services;
}

/** Single service after membership verification. */
export async function getService(
  ownerUid: string,
  businessId: string,
  serviceId: string
): Promise<ServiceRecord> {
  await requireBusinessMembership(ownerUid, businessId);
  const doc = await serviceRef(businessId, serviceId).get();
  if (!doc.exists) {
    throw new ServiceError("This service was not found.", 404);
  }
  return toRecord(doc.id, doc.data() as Omit<ServiceRecord, "serviceId">);
}

/**
 * A historical form definition by version ID (owner-facing; read access to
 * the service implies access to its versions).
 */
export async function getFormVersion(
  ownerUid: string,
  businessId: string,
  serviceId: string,
  versionId: FormVersionId
): Promise<{
  versionId: FormVersionId;
  fields: ServiceFormField[];
  formTitle?: string;
  formDescription?: string;
  formSubmitLabel?: string;
  savedAt: number;
}> {
  await requireBusinessMembership(ownerUid, businessId);
  const doc = await formVersionsRef(businessId, serviceId).doc(versionId).get();
  if (!doc.exists) {
    throw new ServiceError("This form version was not found.", 404);
  }
  const data = doc.data() as {
    fields: ServiceFormField[];
    formTitle?: string;
    formDescription?: string;
    formSubmitLabel?: string;
    savedAt: number;
  };
  return {
    versionId,
    fields: data.fields,
    formTitle: data.formTitle,
    formDescription: data.formDescription,
    formSubmitLabel: data.formSubmitLabel,
    savedAt: data.savedAt,
  };
}

/* ── Mutations ────────────────────────────────────────────────── */

/** Create a service. Starts INACTIVE with no form; activation requires a saved form. */
export async function createService(
  ownerUid: string,
  businessId: string,
  input: z.infer<typeof serviceCreateSchema>
): Promise<ServiceRecord> {
  const { business } = await requireBusinessMembership(ownerUid, businessId);
  void business;

  // Validate + sanitise through the authoritative schema (the API route
  // parses its own body, but this module is the ultimate trust boundary).
  const parsed = serviceCreateSchema.parse(input);

  const existing = await servicesRef(businessId).get();
  if (existing.size >= MAX_SERVICES_PER_BUSINESS) {
    throw new ServiceError(
      `This business already has the maximum of ${MAX_SERVICES_PER_BUSINESS} services.`,
      409
    );
  }

  const now = Date.now();
  const ref = servicesRef(businessId).doc();
  const record: Omit<ServiceRecord, "serviceId"> = {
    businessId,
    name: parsed.name,
    description: parsed.description,
    status: "inactive",
    sortOrder: now, // newest last by default; explicit reorder can change this
    formFields: [],
    formVersionId: null,
    pricingVersionId: null,
    createdAt: now,
    updatedAt: now,
  };
  if (parsed.summary) record.summary = parsed.summary;
  if (parsed.category) record.category = parsed.category;
  await ref.set(record);
  return toRecord(ref.id, record);
}

/** Rename / re-describe a service. Never touches status, ordering or form. */
export async function updateService(
  ownerUid: string,
  businessId: string,
  serviceId: string,
  input: z.infer<typeof serviceUpdateSchema>
): Promise<ServiceRecord> {
  await requireBusinessMembership(ownerUid, businessId);
  const parsed = serviceUpdateSchema.parse(input);

  const now = Date.now();
  const ref = serviceRef(businessId, serviceId);
  const doc = await ref.get();
  if (!doc.exists) {
    throw new ServiceError("This service was not found.", 404);
  }
  const update: Record<string, unknown> = {
    name: parsed.name,
    description: parsed.description,
    updatedAt: now,
  };
  // Empty strings mean "cleared" — remove the optional keys from Firestore.
  if (parsed.summary !== undefined) update.summary = parsed.summary || FieldValue.delete();
  if (parsed.category !== undefined) update.category = parsed.category || FieldValue.delete();
  await ref.update(update);
  const stored = doc.data() as Omit<ServiceRecord, "serviceId">;
  const next: Omit<ServiceRecord, "serviceId"> = { ...stored, name: parsed.name, description: parsed.description, updatedAt: now };
  if (parsed.summary) next.summary = parsed.summary;else delete next.summary;
  if (parsed.category) next.category = parsed.category;else delete next.category;
  return toRecord(serviceId, next);
}

/**
 * Activate / deactivate a service. Activation is refused while the service
 * has no valid saved request form (formVersionId !== null).
 */
export async function setServiceStatus(
  ownerUid: string,
  businessId: string,
  serviceId: string,
  status: ServiceStatus
): Promise<ServiceRecord> {
  await requireBusinessMembership(ownerUid, businessId);
  const ref = serviceRef(businessId, serviceId);
  const doc = await ref.get();
  if (!doc.exists) {
    throw new ServiceError("This service was not found.", 404);
  }
  const current = doc.data() as Omit<ServiceRecord, "serviceId">;
  if (status === "active" && !current.formVersionId) {
    throw new ServiceError(
      "Save a request form for this service before activating it.",
      409
    );
  }
  await ref.update({ status, updatedAt: Date.now() });
  return toRecord(serviceId, { ...current, status, updatedAt: Date.now() });
}

/**
 * Persist a NEW immutable form version and point the service at it, in one
 * transaction. The previous version document is never modified or deleted.
 * Deactivation guard: activation state is untouched here; a service that is
 * active keeps its status (its live form simply updates on next publish).
 */
export async function saveServiceForm(
  ownerUid: string,
  businessId: string,
  serviceId: string,
  fields: z.infer<typeof serviceFormSchema>["fields"],
  formMeta?: { formTitle?: string; formDescription?: string; formSubmitLabel?: string }
): Promise<{ service: ServiceRecord; versionId: FormVersionId }> {
  await requireBusinessMembership(ownerUid, businessId);

  // Validate + sanitise through the authoritative schema, then normalise
  // stable field IDs. This module is the ultimate trust boundary — direct
  // callers cannot bypass label/option validation here.
  const parsed = serviceFormSchema.parse({ fields, ...formMeta });
  const normalised = normaliseFields(parsed.fields);

  for (const field of normalised) {
    if ((field.type === "select" || field.type === "radio" || field.type === "checkbox") && (!field.options || field.options.length === 0)) {
      throw new ServiceError(`The field "${field.label}" needs at least one option.`, 400);
    }
  }

  const now = Date.now();
  const ref = serviceRef(businessId, serviceId);
  const versionRef = formVersionsRef(businessId, serviceId).doc();

  const formMetaStored: {
    formTitle?: string;
    formDescription?: string;
    formSubmitLabel?: string;
  } = {};
  if (parsed.formTitle) formMetaStored.formTitle = parsed.formTitle;
  if (parsed.formDescription) formMetaStored.formDescription = parsed.formDescription;
  if (parsed.formSubmitLabel) formMetaStored.formSubmitLabel = parsed.formSubmitLabel;

  const versionId = await getAdminDb().runTransaction(async (transaction) => {
    const doc = await transaction.get(ref);
    if (!doc.exists) {
      throw new ServiceError("This service was not found.", 404);
    }
    transaction.set(versionRef, {
      versionId: versionRef.id,
      serviceId,
      businessId,
      fields: normalised,
      ...formMetaStored,
      savedAt: now,
      savedBy: ownerUid,
    });
    transaction.update(ref, {
      formFields: normalised,
      formTitle: parsed.formTitle || FieldValue.delete(),
      formDescription: parsed.formDescription || FieldValue.delete(),
      formSubmitLabel: parsed.formSubmitLabel || FieldValue.delete(),
      formVersionId: versionRef.id,
      updatedAt: now,
    });
    return versionRef.id;
  });

  return {
    service: toRecord(serviceId, {
      ...((
        await ref.get()
      ).data() as Omit<ServiceRecord, "serviceId">),
      formFields: normalised,
      formVersionId: versionId,
      updatedAt: now,
    }),
    versionId,
  };
}

/**
 * Reorder services transactionally. Accepts the full ordered list of service
 * IDs; any ID that does not belong to this business aborts the whole write
 * (no partial reorder). Ordering is explicit and persistent via sortOrder.
 */
export async function reorderServices(
  ownerUid: string,
  businessId: string,
  serviceIds: string[]
): Promise<void> {
  await requireBusinessMembership(ownerUid, businessId);
  const db = getAdminDb();
  const now = Date.now();

  await db.runTransaction(async (transaction) => {
    const refs = serviceIds.map((id) => serviceRef(businessId, id));
    const docs = await Promise.all(refs.map((ref) => transaction.get(ref)));
    for (let i = 0; i < docs.length; i++) {
      if (!docs[i].exists) {
        throw new ServiceError("One of the services no longer exists. Refresh and try again.", 409);
      }
    }
    for (let i = 0; i < refs.length; i++) {
      transaction.update(refs[i], { sortOrder: i, updatedAt: now });
    }
  });
}
