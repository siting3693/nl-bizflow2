import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

type ButtonVariant = "primary" | "secondary" | "outline" | "destructive";
type ButtonSize = "sm" | "md" | "lg";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-navy hover:bg-primary-hover shadow-[0_1px_2px_rgba(32,43,60,0.10)]",
  secondary:
    "bg-navy text-warm-white hover:bg-navy-hover shadow-[0_1px_2px_rgba(32,43,60,0.10)]",
  outline:
    "bg-surface text-foreground border border-border hover:bg-surface-muted",
  destructive:
    "bg-danger text-white hover:bg-[#c55a55] shadow-[0_1px_2px_rgba(32,43,60,0.10)]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-sm",
  md: "h-10 px-4 text-[0.9375rem]",
  lg: "h-12 px-6 text-base",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and blocks interaction while pending. */
  loading?: boolean;
  children: ReactNode;
}

/**
 * Base button. Prevents accidental repeated submission while `loading`
 * (disabled + pointer-events none), keeps a visible keyboard focus ring.
 */
export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={[
        "inline-flex select-none items-center justify-center gap-2 rounded-button font-heading font-semibold",
        "transition-[background-color,transform,box-shadow] duration-[180ms] ease-[var(--ease-out-soft)]",
        "hover:-translate-y-px active:translate-y-0",
        "disabled:pointer-events-none disabled:opacity-50",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      ].join(" ")}
      {...rest}
    >
      {loading ? (
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
      ) : null}
      {children}
    </button>
  );
}

/**
 * Icon button — must always receive a meaningful aria-label.
 */
export function IconButton({
  variant = "outline",
  label,
  className = "",
  children,
  ...rest
}: Omit<ButtonProps, "children" | "variant" | "size"> & {
  variant?: "outline" | "ghost" | "destructive";
  label: string;
  children: ReactNode;
}) {
  const variantClass =
    variant === "ghost"
      ? "text-muted-foreground hover:bg-surface-muted hover:text-foreground"
      : variant === "destructive"
        ? "border border-danger-soft bg-danger-soft text-danger hover:bg-[#f2d5d4]"
        : VARIANT_CLASSES.outline;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={[
        "inline-flex h-10 w-10 select-none items-center justify-center rounded-button",
        "transition-[background-color,color] duration-[150ms] ease-[var(--ease-out-soft)]",
        "disabled:pointer-events-none disabled:opacity-50",
        variantClass,
        className,
      ].join(" ")}
      {...rest}
    >
      {children}
    </button>
  );
}
