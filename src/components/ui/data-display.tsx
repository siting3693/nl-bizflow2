import type { ReactNode } from "react";
import { Inbox, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/* ── Loading spinner ── */
export function Spinner({ className = "" }: { className?: string }) {
  return (
    <Loader2
      role="status"
      aria-label="Loading"
      className={`h-6 w-6 animate-spin text-navy ${className}`}
    />
  );
}

/* ── Skeleton ── */
export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-[8px] bg-surface-muted ${className}`}
    />
  );
}

/* ── Empty state ── */
export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 rounded-card border border-dashed border-border bg-surface px-6 py-14 text-center">
      <div
        aria-hidden="true"
        className="flex h-12 w-12 items-center justify-center rounded-full bg-navy-soft text-navy"
      >
        {icon ?? <Inbox className="h-6 w-6" />}
      </div>
      <div className="flex flex-col gap-1">
        <p className="font-heading text-base font-semibold text-foreground">{title}</p>
        {description ? (
          <p className="mx-auto max-w-sm text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/* ── Avatar (initials fallback, deterministic soft background) ── */

const AVATAR_BG = [
  "bg-navy-soft text-navy",
  "bg-primary-soft text-[#8a5a1e]",
  "bg-success-soft text-success",
  "bg-danger-soft text-[#a04340]",
];

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function Avatar({
  name,
  src,
  size = "md",
}: {
  /** Used for initials fallback and alt text. */
  name: string;
  src?: string;
  size?: "sm" | "md" | "lg";
}) {
  const sizeClass =
    size === "sm" ? "h-8 w-8 text-xs" : size === "lg" ? "h-12 w-12 text-base" : "h-10 w-10 text-sm";
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- avatar URLs are arbitrary external sources
      <img src={src} alt={name} className={`${sizeClass} rounded-full object-cover`} />
    );
  }
  return (
    <span
      aria-label={name}
      role="img"
      className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full font-heading font-semibold ${
        AVATAR_BG[hashString(name) % AVATAR_BG.length]
      }`}
    >
      {initials}
    </span>
  );
}

/* ── Metric / stat card ── */
export function StatCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="rounded-card border border-border bg-surface p-6 shadow-[0_1px_3px_rgba(32,43,60,0.06)]">
      <div className="flex items-start justify-between gap-4">
        <p className="font-heading text-sm font-semibold text-muted-foreground">{label}</p>
        {icon ? (
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-button bg-primary-soft text-[#8a5a1e]"
          >
            {icon}
          </span>
        ) : null}
      </div>
      <p className="mt-2 font-heading text-3xl font-bold tracking-tight text-foreground">
        {value}
      </p>
      {hint ? <p className="mt-1 text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/* ── Table primitives: structured, scannable, 1px subtle separators ── */

export function Table({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className="w-full overflow-x-auto rounded-card border border-border bg-surface">
      <table className={`w-full text-left text-sm ${className}`}>{children}</table>
    </div>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return (
    <thead className="bg-surface-muted">
      <tr>{children}</tr>
    </thead>
  );
}

export function TH({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={`px-4 py-3 font-heading text-xs font-semibold uppercase tracking-wide text-muted-foreground ${className}`}
    >
      {children}
    </th>
  );
}

export function TBody({ children }: { children: ReactNode }) {
  return <tbody className="divide-y divide-border">{children}</tbody>;
}

export function TR({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <tr className={`transition-colors duration-[150ms] hover:bg-warm-white/60 ${className}`}>
      {children}
    </tr>
  );
}

export function TD({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <td className={`px-4 py-3 align-middle text-foreground ${className}`}>{children}</td>;
}

/* ── Simple table toolbar: search + primary action, wraps on mobile ── */
export function TableToolbar({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      {children}
    </div>
  );
}

/* ── Loading-state table row helper (colspan spinner) ── */
export function TableLoadingState({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} className="py-10 text-center">
        <span className="inline-flex justify-center">
          <Spinner />
        </span>
      </td>
    </tr>
  );
}

/* ── Empty-state table row helper ── */
export function TableEmptyState({
  cols,
  title,
  description,
  actionLabel,
  onAction,
}: {
  cols: number;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <tr>
      <td colSpan={cols} className="p-4">
        <EmptyState
          title={title}
          description={description}
          action={actionLabel ? <Button onClick={onAction}>{actionLabel}</Button> : undefined}
        />
      </td>
    </tr>
  );
}
