import "server-only";
import { randomBytes } from "crypto";
import { z } from "zod";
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

/**
 * Field schema. fieldId is assigned by the server: the client may omit it
 * (new field) or echo it back (edit); unknown/blank values are replaced.
 */
const fieldBaseSchema = z.object({
  fieldId: z.string().max(40).optional(),
  type: z.enum(SERVICE_TYPES),
  label: safeText(120, true),
  helpText: optionalText(300),
  placeholder: optionalText(120),
  required: z.boolean(),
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
});

export const serviceCreateSchema = z.object({
  action: z.literal("create"),
  name: safeText(100, true),
  description: safeText(1000),
});

export const serviceUpdateSchema = z.object({
  action: z.literal("update"),
  name: safeText(100, true),
  description: safeText(1000),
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
 * values, assign stable server-generated fieldIds, and guarantee choice
 * fields always carry a de-duplicated options array.
 */
function normaliseFields(input: z.infer<typeof serviceFormSchema>["fields"]): ServiceFormField[] {
  return input.map((field) => {
    const base: ServiceFormField = {
      fieldId:
        field.fieldId && /^field_[A-Za-z0-9_-]{4,36}$/.test(field.fieldId)
          ? field.fieldId
          : newFieldId(),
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
): Promise<{ versionId: FormVersionId; fields: ServiceFormField[]; savedAt: number }> {
  await requireBusinessMembership(ownerUid, businessId);
  const doc = await formVersionsRef(businessId, serviceId).doc(versionId).get();
  if (!doc.exists) {
    throw new ServiceError("This form version was not found.", 404);
  }
  const data = doc.data() as { fields: ServiceFormField[]; savedAt: number };
  return { versionId, fields: data.fields, savedAt: data.savedAt };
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
  const parsedName = safeText(100, true).parse(input.name);
  const parsedDescription = safeText(1000).parse(input.description);
  const parsed = serviceCreateSchema.parse({
    action: "create",
    name: parsedName,
    description: parsedDescription,
  });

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
    createdAt: now,
    updatedAt: now,
  };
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
  const parsedName = safeText(100, true).parse(input.name);
  const parsedDescription = safeText(1000).parse(input.description);
  serviceUpdateSchema.parse({ action: "update", name: parsedName, description: parsedDescription });

  const now = Date.now();
  const ref = serviceRef(businessId, serviceId);
  const doc = await ref.get();
  if (!doc.exists) {
    throw new ServiceError("This service was not found.", 404);
  }
  await ref.update({ name: parsedName, description: parsedDescription, updatedAt: now });
  return toRecord(serviceId, {
    ...(doc.data() as Omit<ServiceRecord, "serviceId">),
    name: parsedName,
    description: parsedDescription,
    updatedAt: now,
  });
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
  fields: z.infer<typeof serviceFormSchema>["fields"]
): Promise<{ service: ServiceRecord; versionId: FormVersionId }> {
  await requireBusinessMembership(ownerUid, businessId);

  // Validate + sanitise through the authoritative schema, then normalise
  // stable field IDs. This module is the ultimate trust boundary — direct
  // callers cannot bypass label/option validation here.
  const parsed = serviceFormSchema.parse({ fields });
  const normalised = normaliseFields(parsed.fields);

  for (const field of normalised) {
    if ((field.type === "select" || field.type === "radio" || field.type === "checkbox") && (!field.options || field.options.length === 0)) {
      throw new ServiceError(`The field "${field.label}" needs at least one option.`, 400);
    }
  }

  const now = Date.now();
  const ref = serviceRef(businessId, serviceId);
  const versionRef = formVersionsRef(businessId, serviceId).doc();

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
      savedAt: now,
      savedBy: ownerUid,
    });
    transaction.update(ref, {
      formFields: normalised,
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
