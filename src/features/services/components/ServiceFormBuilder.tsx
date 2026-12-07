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

const MAX_FIELDS = 30;

interface DraftField {
  type: ServiceFieldType;
  label: string;
  helpText: string;
  placeholder: string;
  required: boolean;
  options: string[];
}

function emptyField(type: ServiceFieldType): DraftField {
  return { type, label: "", helpText: "", placeholder: "", required: false, options: CHOICE_TYPES.includes(type) ? ["", ""] : [] };
}

function fromStored(fields: ServiceFormField[]): DraftField[] {
  return fields.map((f) => ({
    type: f.type,
    label: f.label,
    helpText: f.helpText ?? "",
    placeholder: f.placeholder ?? "",
    required: f.required,
    options: f.options ? [...f.options] : [],
  }));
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
      fields.map((f) => ({
        fieldId: service.formFields[fields.indexOf(f)]?.fieldId,
        type: f.type,
        label: f.label,
        helpText: f.helpText || undefined,
        placeholder: f.placeholder || undefined,
        required: f.required,
        options: CHOICE_TYPES.includes(f.type) ? f.options.map((o) => o.trim()).filter(Boolean) : undefined,
      }))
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

        {fields.length === 0 ? (
          <div className="rounded-card border border-dashed border-border p-6 text-center">
            <MutedText>No fields yet. Add a field below — e.g. a name, an email address, or a date.</MutedText>
          </div>
        ) : (
          <ol className="flex flex-col gap-3">
            {fields.map((field, index) => (
              <li key={index} className="rounded-card border border-border bg-surface-muted p-3">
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
