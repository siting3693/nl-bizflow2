"use client";

import {
  createContext,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { ChevronDown, Search } from "lucide-react";
import { Label } from "@/components/ui/typography";

/**
 * Form field wrapper: associates label, control, helper text and validation
 * message with the control via aria attributes (one label per field).
 */

interface FieldContextValue {
  fieldId: string;
  describedBy: string | undefined;
  invalid: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/**
 * Falls back to a standalone field when no <Field> wrapper is present, so
 * controls can also be composed directly (e.g. custom label + checkbox).
 */
function useField(fallbackId: string): FieldContextValue {
  const ctx = useContext(FieldContext);
  if (!ctx) {
    return { fieldId: fallbackId, describedBy: undefined, invalid: false };
  }
  return ctx;
}

export function Field({
  label,
  helperText,
  error,
  required = false,
  children,
  className = "",
}: {
  label: string;
  helperText?: string;
  /** Validation message; switches the control to its invalid state. */
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const helperId = `${fieldId}-helper`;
  const describedBy = error ? errorId : helperText ? helperId : undefined;

  return (
    <FieldContext.Provider value={{ fieldId, describedBy, invalid: Boolean(error) }}>
      <div className={`flex flex-col gap-2 ${className}`}>
        <Label htmlFor={fieldId} required={required}>
          {label}
        </Label>
        {children}
        {helperText && !error ? (
          <p id={helperId} className="text-sm text-muted-foreground">
            {helperText}
          </p>
        ) : null}
        {error ? (
          <p id={errorId} role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}

const CONTROL_BASE_CLASSES = [
  "w-full rounded-input border bg-surface px-3 text-[0.9375rem] text-foreground",
  "transition-[border-color,box-shadow] duration-[150ms] ease-[var(--ease-out-soft)]",
  "placeholder:text-muted-foreground/70",
  "focus:outline-none focus:ring-2 focus:ring-navy/40 focus:border-navy",
  "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted-foreground",
].join(" ");

function controlStateClasses(invalid: boolean): string {
  return invalid
    ? "border-danger focus:ring-danger/40 focus:border-danger"
    : "border-border hover:border-muted-foreground/50";
}

export function Input({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  const fallbackId = useId();
  const { fieldId, describedBy, invalid } = useField(fallbackId);
  return (
    <input
      id={fieldId}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      className={`${CONTROL_BASE_CLASSES} h-11 ${controlStateClasses(invalid)} ${className}`}
      {...rest}
    />
  );
}

export function Textarea({
  className = "",
  rows = 4,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const fallbackId = useId();
  const { fieldId, describedBy, invalid } = useField(fallbackId);
  return (
    <textarea
      id={fieldId}
      rows={rows}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      className={`${CONTROL_BASE_CLASSES} py-2 ${controlStateClasses(invalid)} ${className}`}
      {...rest}
    />
  );
}

export function Select({
  className = "",
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  const fallbackId = useId();
  const { fieldId, describedBy, invalid } = useField(fallbackId);
  return (
    <div className="relative">
      <select
        id={fieldId}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={`${CONTROL_BASE_CLASSES} h-11 appearance-none pr-10 ${controlStateClasses(invalid)} ${className}`}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  );
}

export function Checkbox({
  className = "",
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  const fallbackId = useId();
  const { fieldId, describedBy, invalid } = useField(fallbackId);
  return (
    <input
      id={fieldId}
      type="checkbox"
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      className={`h-4 w-4 rounded-[4px] border border-border text-navy accent-[var(--color-navy)]
        disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...rest}
    />
  );
}

export function Radio({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  const fallbackId = useId();
  const { fieldId, describedBy } = useField(fallbackId);
  return (
    <input
      id={fieldId}
      type="radio"
      aria-describedby={describedBy}
      className={`h-4 w-4 accent-[var(--color-navy)]
        disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...rest}
    />
  );
}

export function Switch({
  checked,
  onCheckedChange,
  disabled = false,
  className = "",
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const fallbackId = useId();
  const { fieldId, describedBy } = useField(fallbackId);
  return (
    <button
      id={fieldId}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={[
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-[180ms] ease-[var(--ease-out-soft)]",
        "disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-success" : "bg-border-subtle",
        className,
      ].join(" ")}
    >
      <span
        aria-hidden="true"
        className={[
          "inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-[180ms] ease-[var(--ease-out-soft)]",
          checked ? "translate-x-6" : "translate-x-1",
        ].join(" ")}
      />
    </button>
  );
}

/** Search input with leading icon; accepts all native input props. */
export function SearchInput({
  className = "",
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const fallbackId = useId();
  const { fieldId, describedBy, invalid } = useField(fallbackId);
  return (
    <div className="relative">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
      />
      <input
        id={fieldId}
        type="search"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={`${CONTROL_BASE_CLASSES} h-11 pl-9 ${controlStateClasses(invalid)} ${className}`}
        {...rest}
      />
    </div>
  );
}
