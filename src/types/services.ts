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
 *
 * Validation config is optional and type-specific:
 *   - text-like types (text/textarea/email/phone): minLength / maxLength
 *   - number: minValue / maxValue / numberFormat
 *   - date: minDate / maxDate (ISO yyyy-mm-dd)
 * Irrelevant properties for a field's type are stripped server-side.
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
  /** Text-like types only: minimum input length (>= 0, <= maxLength). */
  minLength?: number;
  /** Text-like types only: maximum input length (>= 1, <= 1000). */
  maxLength?: number;
  /** Number fields only: minimum accepted value. */
  minValue?: number;
  /** Number fields only: maximum accepted value. */
  maxValue?: number;
  /** Number fields only: restrict to whole numbers or allow decimals. */
  numberFormat?: "integer" | "decimal";
  /** Date fields only: earliest accepted date, ISO yyyy-mm-dd. */
  minDate?: string;
  /** Date fields only: latest accepted date, ISO yyyy-mm-dd. */
  maxDate?: string;
}

export type ServiceFormField = ServiceFormFieldBase;

export interface ServiceFormVersion {
  versionId: FormVersionId;
  serviceId: ServiceId;
  businessId: BusinessId;
  fields: ServiceFormField[];
  formTitle?: string;
  formDescription?: string;
  formSubmitLabel?: string;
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
  /** Optional short marketing summary for dashboard/template display. */
  summary?: string;
  /** Optional free-form grouping label chosen by the owner. */
  category?: string;
  /** Current saved form definition (denormalised from the version doc). */
  formFields: ServiceFormField[];
  /** Optional form-level heading shown above the form. */
  formTitle?: string;
  /** Optional form-level description shown under the form title. */
  formDescription?: string;
  /** Configurable submit-button label (bounded server-side). */
  formSubmitLabel?: string;
  /** Pointer to the current immutable form version. Null until a form is saved. */
  formVersionId: FormVersionId | null;
  /** Pointer to the active immutable pricing version (Phase 9). Null until pricing is saved. */
  pricingVersionId: string | null;
  /** ISO 4217 currency code stamped when pricing is saved (Phase 9). */
  currency?: string;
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
  formTitle?: string;
  formDescription?: string;
  formSubmitLabel?: string;
  formVersionId: FormVersionId | null;
  /** Frozen pricing as of publish time (Phase 9). Absent in older snapshots. */
  pricing?: {
    mode: "fixed" | "starting" | "dynamic" | "quote";
    currency: string;
    fixedAmount?: number;
    pricingVersionId: string | null;
  } | null;
  publishedAt: number;
}

/** Public/preview view of a service rendered by the website templates. */
export interface WebsiteServiceView {
  serviceId: ServiceId;
  name: string;
  description: string;
  summary?: string;
  category?: string;
  /** True when a request form is attached (request submission is a later phase). */
  hasRequestForm: boolean;
  /** Optional frozen form metadata for template display (submit label, etc.). */
  formTitle?: string;
  formDescription?: string;
  formSubmitLabel?: string;
  /** Published pricing (Phase 9). Null when the service has no pricing. */
  pricing?: {
    mode: "fixed" | "starting" | "dynamic" | "quote";
    currency: string;
    fixedAmount?: number;
  } | null;
}
