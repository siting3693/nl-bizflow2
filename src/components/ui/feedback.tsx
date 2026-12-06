"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";

/* ── Status badge ─────────────────────────────────────────────── */

export type BadgeVariant =
  | "pending"
  | "success"
  | "warning"
  | "rejected"
  | "neutral"
  | "info";

/**
 * Status badge. Meaning is communicated by dot + text label, not colour alone.
 */
export function Badge({
  variant = "neutral",
  children,
  className = "",
}: {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}) {
  const styles: Record<BadgeVariant, { bg: string; dot: string; text: string }> = {
    pending: { bg: "bg-warning-soft", dot: "bg-warning", text: "text-[#8a5a1e]" },
    success: { bg: "bg-success-soft", dot: "bg-success", text: "text-success" },
    warning: { bg: "bg-warning-soft", dot: "bg-warning", text: "text-[#8a5a1e]" },
    rejected: { bg: "bg-danger-soft", dot: "bg-danger", text: "text-[#a04340]" },
    neutral: { bg: "bg-surface-muted", dot: "bg-muted-foreground", text: "text-muted-foreground" },
    info: { bg: "bg-navy-soft", dot: "bg-navy", text: "text-navy" },
  };
  const s = styles[variant];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${s.bg} ${s.text} ${className}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {children}
    </span>
  );
}

/* ── Alert ────────────────────────────────────────────────────── */

type AlertVariant = "success" | "warning" | "error" | "info";

const ALERT_CONFIG: Record<AlertVariant, { icon: LucideIcon; soft: string; fg: string; role: string }> = {
  success: { icon: CheckCircle2, soft: "bg-success-soft", fg: "text-success", role: "status" },
  warning: { icon: AlertTriangle, soft: "bg-warning-soft", fg: "text-[#8a5a1e]", role: "status" },
  error: { icon: XCircle, soft: "bg-danger-soft", fg: "text-[#a04340]", role: "alert" },
  info: { icon: Info, soft: "bg-navy-soft", fg: "text-navy", role: "status" },
};

export function Alert({
  variant = "info",
  title,
  children,
  className = "",
}: {
  variant?: AlertVariant;
  title: string;
  children?: ReactNode;
  className?: string;
}) {
  const config = ALERT_CONFIG[variant];
  const Icon = config.icon;
  return (
    <div
      role={config.role}
      className={`flex gap-3 rounded-card border border-border p-4 ${config.soft} ${className}`}
    >
      <Icon aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${config.fg}`} />
      <div className="flex flex-col gap-1">
        <p className={`font-heading text-sm font-semibold ${config.fg}`}>{title}</p>
        {children ? <div className="text-sm text-foreground/80">{children}</div> : null}
      </div>
    </div>
  );
}

/** Inline validation message for use outside <Field>. */
export function ValidationMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm font-medium text-danger">
      {children}
    </p>
  );
}

/* ── Tooltip (CSS-only, hover + focus reachable, no portal needed) ── */

export function Tooltip({
  content,
  children,
  className = "",
}: {
  content: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`group relative inline-flex ${className}`}>
      {children}
      <span
        role="tooltip"
        className={[
          "pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-navy px-2.5 py-1.5",
          "text-xs font-medium text-warm-white opacity-0 shadow-lg",
          "transition-opacity duration-[150ms] ease-[var(--ease-out-soft)]",
          "group-hover:opacity-100 group-focus-within:opacity-100",
        ].join(" ")}
      >
        {content}
      </span>
    </span>
  );
}

/* ── Modal dialog ─────────────────────────────────────────────── */

/**
 * Modal dialog. Blocks background interaction, closes on Escape, restores
 * focus to the trigger on close, traps Tab within the dialog.
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previouslyFocused.current = document.activeElement as HTMLElement;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key === "Tab" && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";
    // Move focus into the dialog on open.
    requestAnimationFrame(() => {
      panelRef.current
        ?.querySelector<HTMLElement>("h2, button, input, [tabindex]:not([tabindex='-1'])")
        ?.focus();
    });
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
      previouslyFocused.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  const maxWidth = size === "sm" ? "max-w-sm" : size === "lg" ? "max-w-2xl" : "max-w-lg";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-navy/40 backdrop-blur-[2px]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative w-full ${maxWidth} animate-[modal-in_220ms_var(--ease-out-soft)] rounded-card border border-border bg-surface p-6 shadow-[0_16px_48px_rgba(32,43,60,0.18)]`}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="font-heading text-lg font-semibold text-foreground">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-button p-1.5 text-muted-foreground transition-colors duration-[150ms] hover:bg-surface-muted hover:text-foreground"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        {children ? <div className="text-[0.9375rem] text-foreground/85">{children}</div> : null}
        {footer ? <div className="mt-6 flex justify-end gap-3">{footer}</div> : null}
      </div>
    </div>
  );
}

/** Pre-assembled confirmation dialog on top of Modal. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? "destructive" : "primary"}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {description ? <p>{description}</p> : null}
    </Modal>
  );
}

/* ── Toast presentation ───────────────────────────────────────── */

export type ToastVariant = "success" | "error" | "info";

const TOAST_CONFIG: Record<ToastVariant, { icon: LucideIcon; soft: string; fg: string }> = {
  success: { icon: CheckCircle2, soft: "bg-success-soft", fg: "text-success" },
  error: { icon: XCircle, soft: "bg-danger-soft", fg: "text-[#a04340]" },
  info: { icon: Info, soft: "bg-navy-soft", fg: "text-navy" },
};

/**
 * Toast presentation component. Role="status" keeps it screen-reader friendly;
 * never render stack traces or sensitive data in a toast.
 */
export function Toast({
  variant = "info",
  message,
  onDismiss,
}: {
  variant?: ToastVariant;
  message: string;
  onDismiss?: () => void;
}) {
  const config = TOAST_CONFIG[variant];
  const Icon = config.icon;
  return (
    <div
      role="status"
      className={`flex items-center gap-3 rounded-card border border-border px-4 py-3 shadow-[0_6px_16px_rgba(32,43,60,0.10)] ${config.soft}`}
    >
      <Icon aria-hidden="true" className={`h-5 w-5 shrink-0 ${config.fg}`} />
      <p className="flex-1 text-sm font-medium text-foreground">{message}</p>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded p-1 text-muted-foreground transition-colors duration-[150ms] hover:text-foreground"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

/* ── Dropdown menu ────────────────────────────────────────────── */

export interface DropdownMenuItem {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
}

/**
 * Lightweight dropdown menu. Closes on outside click and Escape.
 */
export function DropdownMenu({
  trigger,
  items,
  align = "end",
}: {
  trigger: ReactNode;
  items: DropdownMenuItem[];
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-flex">
      <span
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen((v) => !v);
          }
        }}
        role="button"
        tabIndex={0}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {trigger}
      </span>
      {open ? (
        <div
          role="menu"
          className={[
            "absolute top-full z-40 mt-2 min-w-44 rounded-card border border-border bg-surface p-1.5 shadow-[0_8px_24px_rgba(32,43,60,0.12)]",
            "animate-[dropdown-in_180ms_var(--ease-out-soft)]",
            align === "end" ? "right-0" : "left-0",
          ].join(" ")}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                item.onSelect();
                setOpen(false);
              }}
              className={[
                "w-full rounded-[8px] px-3 py-2 text-left text-sm transition-colors duration-[150ms]",
                item.destructive
                  ? "text-danger hover:bg-danger-soft"
                  : "text-foreground hover:bg-surface-muted",
              ].join(" ")}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
