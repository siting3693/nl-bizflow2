import type { BusinessId } from "@/types/domain";

/**
 * Service management and dynamic request forms (Phase 8).
 *
 * Storage:
 *   - Service documents: businesses/{businessId}/services/{serviceId}
 *   - Immutable form-definition versions:
 *       businesses/{businessId}/services/{serviceId}/formVersions/{versionId}
 *
 * Versioning model: every successful form update creates a NEW version
 * document inside the save transaction and moves the service's
 * formVersionId pointer. Previous definitions are preserved permanently,
 * independent of website publishing. Website publishing additionally
 * snapshots the ACTIVE services (with their current form definition)
 * into the website version document, so draft service/form edits never
 * silently change the live public website (Phase 7 separation intact).
 */

export type ServiceId = string;
export type FormVersionId = string;

/** Stable per-field identifier — assigned server-side, immutable once created. */
export type ServiceFieldId = string;

export type ServiceStatus = "active" | "inactive";

/** All nine supported dynamic-form field types. */
export type ServiceFieldType =
  | "text"
  | "textarea"
  | "email"
  | "phone"
  | "number"
  | "date"
  | "select"
  | "radio"
  | "checkbox";

/**
 * One dynamic form field. `checkbox` renders MULTIPLE selectable options
 * (zero or more may be chosen); `radio` allows exactly one choice;
 * `select` is a dropdown with exactly one choice.
 */
interface ServiceFormFieldBase {
  fieldId: ServiceFieldId;
  type: ServiceFieldType;
  /** Shown to customers as the field label. */
  label: string;
  /** Optional helper text under the label. */
  helpText?: string;
  /** Optional placeholder for text-like inputs. */
  placeholder?: string;
  required: boolean;
  /** Only for select / radio / checkbox. */
  options?: string[];
}

export type ServiceFormField = ServiceFormFieldBase;

export interface ServiceFormVersion {
  versionId: FormVersionId;
  serviceId: ServiceId;
  businessId: BusinessId;
  fields: ServiceFormField[];
  savedAt: number;
  savedBy: string;
}

/**
 * Service document. New services start INACTIVE and cannot be activated
 * until a valid, saved request form exists (formVersionId !== null).
 */
export interface ServiceRecord {
  serviceId: ServiceId;
  businessId: BusinessId;
  name: string;
  description: string;
  status: ServiceStatus;
  /** Explicit persistent ordering (lower renders first). */
  sortOrder: number;
  /** Current saved form definition (denormalised from the version doc). */
  formFields: ServiceFormField[];
  /** Pointer to the current immutable form version. Null until a form is saved. */
  formVersionId: FormVersionId | null;
  createdAt: number;
  updatedAt: number;
}

/** Service projection embedded in website publishing snapshots (Phase 7 versions). */
export interface PublishedServiceSnapshot {
  serviceId: ServiceId;
  name: string;
  description: string;
  sortOrder: number;
  /** Frozen form definition as of publish time. */
  formFields: ServiceFormField[];
  formVersionId: FormVersionId | null;
  publishedAt: number;
}

/** Public/preview view of a service rendered by the website templates. */
export interface WebsiteServiceView {
  serviceId: ServiceId;
  name: string;
  description: string;
  /** True when a request form is attached (request submission is a later phase). */
  hasRequestForm: boolean;
}
