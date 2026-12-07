"use client";

import { useMemo, useState } from "react";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Modal } from "@/components/ui/feedback";
import { Field, Input, Select, Switch } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { SectionHeading, MutedText } from "@/components/ui/typography";
import { saveServiceForm } from "@/lib/services/client-actions";
import type { ServiceFormField, ServiceFieldType, ServiceRecord } from "@/types/services";

/**
 * Per-service dynamic request form builder (Phase 8). Supports all nine
 * field types; checkbox fields hold multiple selectable options, radio and
 * select fields hold single-choice options. Saving always creates a new
 * immutable form version server-side — previous definitions are preserved.
 *
 * Field identity: every draft field carries a stable fieldId that travels
 * with the field through edits, type changes and reorders — array positions
 * are never used to identify an existing field. Newly created fields get a
 * locally generated draft ID; the server replaces unknown/blank IDs with its
 * own and rejects duplicates.
 */

type Props = {
  businessId: string;
  service: ServiceRecord;
  onClose: () => void;
  onSaved: (service: ServiceRecord) => void;
};

const FIELD_TYPE_OPTIONS: { value: ServiceFieldType; label: string }[] = [
  { value: "text", label: "Short text" },
  { value: "textarea", label: "Long text" },
  { value: "email", label: "Email address" },
  { value: "phone", label: "Phone number" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "select", label: "Dropdown (single choice)" },
  { value: "radio", label: "Radio buttons (single choice)" },
  { value: "checkbox", label: "Checkboxes (multiple choice)" },
];

const CHOICE_TYPES: ServiceFieldType[] = ["select", "radio", "checkbox"];
const TEXT_LIKE_TYPES: ServiceFieldType[] = ["text", "textarea", "email", "phone"];

const MAX_FIELDS = 30;

interface DraftField {
  /** Stable identity — generated locally for new fields, preserved on edit/reorder. */
  fieldId: string;
  type: ServiceFieldType;
  label: string;
  helpText: string;
  placeholder: string;
  required: boolean;
  options: string[];
  minLength: string;
  maxLength: string;
  minValue: string;
  maxValue: string;
  numberFormat: "integer" | "decimal";
  minDate: string;
  maxDate: string;
}

/** Locally generated draft ID — server accepts field_ IDs and owns the final assignment. */
function newDraftFieldId(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `field_draft_${Date.now().toString(36)}_${random}`;
}

function emptyField(type: ServiceFieldType): DraftField {
  return {
    fieldId: newDraftFieldId(),
    type,
    label: "",
    helpText: "",
    placeholder: "",
    required: false,
    options: CHOICE_TYPES.includes(type) ? ["", ""] : [],
    minLength: "",
    maxLength: "",
    minValue: "",
    maxValue: "",
    numberFormat: "integer",
    minDate: "",
    maxDate: "",
  };
}

function fromStored(fields: ServiceFormField[]): DraftField[] {
  return fields.map((f) => ({
    fieldId: f.fieldId,
    type: f.type,
    label: f.label,
    helpText: f.helpText ?? "",
    placeholder: f.placeholder ?? "",
    required: f.required,
    options: f.options ? [...f.options] : [],
    minLength: f.minLength !== undefined ? String(f.minLength) : "",
    maxLength: f.maxLength !== undefined ? String(f.maxLength) : "",
    minValue: f.minValue !== undefined ? String(f.minValue) : "",
    maxValue: f.maxValue !== undefined ? String(f.maxValue) : "",
    numberFormat: f.numberFormat ?? "integer",
    minDate: f.minDate ?? "",
    maxDate: f.maxDate ?? "",
  }));
}

/** Numeric bounds parse as finite numbers when given, else undefined. */
function parseBound(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function validateDraft(fields: DraftField[]): string | null {
  if (fields.length > MAX_FIELDS) return `A form can have at most ${MAX_FIELDS} fields.`;
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    const n = i + 1;
    if (!f.label.trim()) return `Field ${n}: enter a label.`;
    if (f.label.length > 120) return `Field ${n}: the label is too long (max 120 characters).`;
    if (f.helpText.length > 300) return `Field ${n}: the helper text is too long (max 300 characters).`;
    if (f.placeholder.length > 120) return `Field ${n}: the placeholder is too long (max 120 characters).`;
    if (TEXT_LIKE_TYPES.includes(f.type)) {
      const min = f.minLength.trim() === "" ? null : Number(f.minLength);
      const max = f.maxLength.trim() === "" ? null : Number(f.maxLength);
      if (min !== null && (!Number.isInteger(min) || min < 0))
        return `Field ${n}: minimum length must be a whole number of 0 or more.`;
      if (max !== null && (!Number.isInteger(max) || max < 1))
        return `Field ${n}: maximum length must be a whole number of 1 or more.`;
      if (min !== null && max !== null && min > max)
        return `Field ${n}: minimum length cannot exceed maximum length.`;
    }
    if (f.type === "number") {
      const min = parseBound(f.minValue);
      const max = parseBound(f.maxValue);
      if (Number.isNaN(min) || Number.isNaN(max))
        return `Field ${n}: number bounds must be valid numbers.`;
      if (min !== undefined && max !== undefined && min > max)
        return `Field ${n}: minimum value cannot exceed maximum value.`;
    }
    if (f.type === "date") {
      if (f.minDate && f.maxDate && Date.parse(f.minDate) > Date.parse(f.maxDate))
        return `Field ${n}: the start date cannot be after the end date.`;
    }
    if (CHOICE_TYPES.includes(f.type)) {
      const filled = f.options.map((o) => o.trim()).filter(Boolean);
      if (filled.length === 0) return `Field ${n}: provide at least one option.`;
      if (filled.length > 20) return `Field ${n}: at most 20 options are allowed.`;
      if (filled.some((o) => o.length > 100)) return `Field ${n}: an option is too long (max 100 characters).`;
      if (new Set(filled).size !== filled.length) return `Field ${n}: options must be unique.`;
    }
  }
  return null;
}

export function ServiceFormBuilder({ businessId, service, onClose, onSaved }: Props) {
  const [fields, setFields] = useState<DraftField[]>(() => fromStored(service.formFields));
  const [formTitle, setFormTitle] = useState(service.formTitle ?? "");
  const [formDescription, setFormDescription] = useState(service.formDescription ?? "");
  const [formSubmitLabel, setFormSubmitLabel] = useState(service.formSubmitLabel ?? "");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const validationError = useMemo(() => validateDraft(fields), [fields]);

  function updateField(index: number, patch: Partial<DraftField>) {
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  }

  function addField(type: ServiceFieldType) {
    setFields((prev) => (prev.length >= MAX_FIELDS ? prev : [...prev, emptyField(type)]));
  }

  function removeField(index: number) {
    setFields((prev) => prev.filter((_, i) => i !== index));
  }

  function moveField(index: number, direction: -1 | 1) {
    const target = index + direction;
    setFields((prev) => {
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  async function handleSave() {
    const problem = validateDraft(fields);
    if (problem) {
      setError(problem);
      return;
    }
    setWorking(true);
    setError(null);
    const result = await saveServiceForm(
      businessId,
      service.serviceId,
      fields.map((f) => {
        // The stable fieldId travels with the field; draft IDs (never saved
        // before) are sent as-is and the server assigns final ones.
        const payload: ServiceFormField = {
          fieldId: f.fieldId,
          type: f.type,
          label: f.label.trim(),
          required: f.required,
        };
        if (f.helpText.trim()) payload.helpText = f.helpText.trim();
        if (f.placeholder.trim()) payload.placeholder = f.placeholder.trim();
        if (CHOICE_TYPES.includes(f.type)) {
          payload.options = f.options.map((o) => o.trim()).filter(Boolean);
        } else if (TEXT_LIKE_TYPES.includes(f.type)) {
          if (f.minLength.trim() !== "") payload.minLength = Number(f.minLength);
          if (f.maxLength.trim() !== "") payload.maxLength = Number(f.maxLength);
        } else if (f.type === "number") {
          if (f.minValue.trim() !== "") payload.minValue = Number(f.minValue);
          if (f.maxValue.trim() !== "") payload.maxValue = Number(f.maxValue);
          payload.numberFormat = f.numberFormat;
        } else if (f.type === "date") {
          if (f.minDate) payload.minDate = f.minDate;
          if (f.maxDate) payload.maxDate = f.maxDate;
        }
        return payload;
      }),
      {
        formTitle: formTitle.trim() || undefined,
        formDescription: formDescription.trim() || undefined,
        formSubmitLabel: formSubmitLabel.trim() || undefined,
      }
    );
    setWorking(false);
    if (result.ok && result.service) {
      onSaved(result.service);
    } else {
      setError(result.error ?? "Saving the form failed. Your changes are preserved.");
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Request form — ${service.name}`}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={working}>Cancel</Button>
          <Button loading={working} disabled={validationError !== null} onClick={handleSave}>
            Save form
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <MutedText size="sm">
          Fields are listed in the order customers will see them. Saving creates a new form
          version — the previous definition is kept in the version history.
        </MutedText>

        {error ? <Alert variant="error" title="Check the form">{error}</Alert> : null}

        <div className="grid gap-3 sm:grid-cols-2 rounded-card border border-border bg-surface-muted p-3">
          <Field label="Form title (optional)" helperText="Shown above the form on your website.">
            <Input
              value={formTitle}
              maxLength={120}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g. Request a quote"
            />
          </Field>
          <Field label="Submit button label (optional)" helperText="Defaults to “Send request”.">
            <Input
              value={formSubmitLabel}
              maxLength={40}
              onChange={(e) => setFormSubmitLabel(e.target.value)}
              placeholder="Send request"
            />
          </Field>
          <Field label="Form description (optional)" className="sm:col-span-2">
            <Input
              value={formDescription}
              maxLength={500}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Tell customers what happens after they submit."
            />
          </Field>
        </div>

        {fields.length === 0 ? (
          <div className="rounded-card border border-dashed border-border p-6 text-center">
            <MutedText>No fields yet. Add a field below — e.g. a name, an email address, or a date.</MutedText>
          </div>
        ) : (
          <ol className="flex flex-col gap-3">
            {fields.map((field, index) => (
              <li
                key={field.fieldId}
                className="rounded-card border border-border bg-surface-muted p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <SectionHeading as="h4">
                    <span className="inline-flex items-center gap-1">
                      <GripVertical aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground" />
                      Field {index + 1}
                    </span>
                  </SectionHeading>
                  <div className="flex items-center gap-1">
                    <IconButton label="Move up" disabled={index === 0} onClick={() => moveField(index, -1)}>
                      ↑
                    </IconButton>
                    <IconButton
                      label="Move down"
                      disabled={index === fields.length - 1}
                      onClick={() => moveField(index, 1)}
                    >
                      ↓
                    </IconButton>
                    <IconButton label="Remove field" onClick={() => removeField(index)}>
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </div>
                </div>

                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <Field label="Field type">
                    <Select
                      value={field.type}
                      onChange={(e) => {
                        const type = e.target.value as ServiceFieldType;
                        const options = CHOICE_TYPES.includes(type)
                          ? (CHOICE_TYPES.includes(field.type) ? field.options : ["", ""])
                          : [];
                        updateField(index, { type, options });
                      }}
                    >
                      {FIELD_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Label" required>
                    <Input
                      value={field.label}
                      maxLength={120}
                      onChange={(e) => updateField(index, { label: e.target.value })}
                      placeholder="e.g. Preferred date"
                    />
                  </Field>
                  <Field label="Helper text (optional)">
                    <Input
                      value={field.helpText}
                      maxLength={300}
                      onChange={(e) => updateField(index, { helpText: e.target.value })}
                    />
                  </Field>
                  {!CHOICE_TYPES.includes(field.type) && field.type !== "textarea" ? (
                    <Field label="Placeholder (optional)">
                      <Input
                        value={field.placeholder}
                        maxLength={120}
                        onChange={(e) => updateField(index, { placeholder: e.target.value })}
                      />
                    </Field>
                  ) : null}
                  {TEXT_LIKE_TYPES.includes(field.type) ? (
                    <>
                      <Field label="Minimum length (optional)">
                        <Input
                          type="number"
                          min={0}
                          value={field.minLength}
                          onChange={(e) => updateField(index, { minLength: e.target.value })}
                          placeholder="0"
                        />
                      </Field>
                      <Field label="Maximum length (optional)">
                        <Input
                          type="number"
                          min={1}
                          value={field.maxLength}
                          onChange={(e) => updateField(index, { maxLength: e.target.value })}
                          placeholder="e.g. 200"
                        />
                      </Field>
                    </>
                  ) : null}
                  {field.type === "number" ? (
                    <>
                      <Field label="Minimum value (optional)">
                        <Input
                          type="number"
                          value={field.minValue}
                          onChange={(e) => updateField(index, { minValue: e.target.value })}
                        />
                      </Field>
                      <Field label="Maximum value (optional)">
                        <Input
                          type="number"
                          value={field.maxValue}
                          onChange={(e) => updateField(index, { maxValue: e.target.value })}
                        />
                      </Field>
                      <Field label="Number format">
                        <Select
                          value={field.numberFormat}
                          onChange={(e) =>
                            updateField(index, { numberFormat: e.target.value as DraftField["numberFormat"] })
                          }
                        >
                          <option value="integer">Whole numbers only</option>
                          <option value="decimal">Decimals allowed</option>
                        </Select>
                      </Field>
                    </>
                  ) : null}
                  {field.type === "date" ? (
                    <>
                      <Field label="Earliest date (optional)">
                        <Input
                          type="date"
                          value={field.minDate}
                          onChange={(e) => updateField(index, { minDate: e.target.value })}
                        />
                      </Field>
                      <Field label="Latest date (optional)">
                        <Input
                          type="date"
                          value={field.maxDate}
                          onChange={(e) => updateField(index, { maxDate: e.target.value })}
                        />
                      </Field>
                    </>
                  ) : null}
                </div>

                {CHOICE_TYPES.includes(field.type) ? (
                  <div className="mt-2">
                    <Field
                      label="Options"
                      required
                      helperText={
                        field.type === "checkbox"
                          ? "Customers can select any number of these options."
                          : "Customers choose exactly one of these options."
                      }
                    >
                      <div className="flex flex-col gap-2">
                        {field.options.map((option, optIdx) => (
                          <div key={optIdx} className="flex items-center gap-2">
                            <Input
                              value={option}
                              maxLength={100}
                              onChange={(e) => {
                                const options = [...field.options];
                                options[optIdx] = e.target.value;
                                updateField(index, { options });
                              }}
                              placeholder={`Option ${optIdx + 1}`}
                            />
                            <IconButton
                              label="Remove option"
                              disabled={field.options.length <= 1}
                              onClick={() => {
                                const options = field.options.filter((_, i) => i !== optIdx);
                                updateField(index, { options });
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </IconButton>
                          </div>
                        ))}
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={field.options.length >= 20}
                          onClick={() => updateField(index, { options: [...field.options, ""] })}
                        >
                          <Plus aria-hidden="true" className="h-4 w-4" />
                          Add option
                        </Button>
                      </div>
                    </Field>
                  </div>
                ) : null}

                <div className="mt-2">
                  <Switch
                    checked={field.required}
                    onCheckedChange={(checked) => updateField(index, { required: checked })}
                    disabled={false}
                  />
                  <span className="ml-2 text-sm">Customers must fill in this field</span>
                </div>
              </li>
            ))}
          </ol>
        )}

        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          <span className="w-full text-sm font-medium text-muted-foreground">Add a field:</span>
          {FIELD_TYPE_OPTIONS.map((opt) => (
            <Button key={opt.value} variant="outline" size="sm" onClick={() => addField(opt.value)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {opt.label}
            </Button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
