"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Field, Input } from "@/components/ui/form";

/**
 * Password input with an accessible show/hide toggle.
 */
export function PasswordField({
  label,
  helperText,
  error,
  required = true,
  value,
  onChange,
  autoComplete,
  name,
}: {
  label: string;
  helperText?: string;
  error?: string;
  required?: boolean;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  name?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <Field label={label} helperText={helperText} error={error} required={required}>
      <div className="relative">
        <Input
          type={visible ? "text" : "password"}
          value={value}
          name={name}
          autoComplete={autoComplete}
          onChange={(event) => onChange(event.target.value)}
          className="pr-11"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-2 text-muted-foreground transition-colors duration-[150ms] hover:text-foreground"
        >
          {visible ? (
            <EyeOff aria-hidden="true" className="h-4 w-4" />
          ) : (
            <Eye aria-hidden="true" className="h-4 w-4" />
          )}
        </button>
      </div>
    </Field>
  );
}
