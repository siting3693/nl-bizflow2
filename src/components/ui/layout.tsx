import type { ElementType, ReactNode } from "react";

/**
 * Page container: max-width wrapper with 8px-grid responsive padding.
 * Use one per page to centre content; use Section for vertical grouping inside.
 */
export function PageContainer({
  children,
  className = "",
  as: Tag = "div",
  width = "default",
}: {
  children: ReactNode;
  className?: string;
  as?: ElementType;
  width?: "default" | "wide" | "narrow";
}) {
  const maxWidth =
    width === "wide" ? "max-w-7xl" : width === "narrow" ? "max-w-3xl" : "max-w-5xl";
  return (
    <Tag className={`mx-auto w-full px-4 sm:px-6 lg:px-8 ${maxWidth} ${className}`}>
      {children}
    </Tag>
  );
}

const SECTION_SPACING = {
  none: "",
  default: "py-8",
  loose: "py-12",
} as const;

/** Section: vertical block with consistent spacing rhythm on the 8px grid. */
export function Section({
  children,
  className = "",
  as: Tag = "section",
  spacing = "default",
  id,
}: {
  children: ReactNode;
  className?: string;
  as?: ElementType;
  spacing?: keyof typeof SECTION_SPACING;
  id?: string;
}) {
  return (
    <Tag id={id} className={`${SECTION_SPACING[spacing]} ${className}`}>
      {children}
    </Tag>
  );
}

const GAP_CLASSES = {
  1: "gap-1",
  2: "gap-2",
  3: "gap-3",
  4: "gap-4",
  6: "gap-6",
  8: "gap-8",
  10: "gap-10",
} as const;

const ALIGN_CLASSES = {
  start: "items-start",
  center: "items-center",
  end: "items-end",
  baseline: "items-baseline",
} as const;

/** Vertical stack with 8px-grid gap. */
export function Stack({
  children,
  className = "",
  gap = 4,
}: {
  children: ReactNode;
  className?: string;
  gap?: keyof typeof GAP_CLASSES;
}) {
  return <div className={`flex flex-col ${GAP_CLASSES[gap]} ${className}`}>{children}</div>;
}

/** Horizontal inline layout with 8px-grid gap, wraps on narrow screens. */
export function Inline({
  children,
  className = "",
  gap = 4,
  align = "center",
}: {
  children: ReactNode;
  className?: string;
  gap?: keyof typeof GAP_CLASSES;
  align?: keyof typeof ALIGN_CLASSES;
}) {
  return (
    <div className={`flex flex-wrap ${ALIGN_CLASSES[align]} ${GAP_CLASSES[gap]} ${className}`}>
      {children}
    </div>
  );
}

/** Responsive grid: 1 column on mobile, configurable columns from sm upward. */
export function Grid({
  children,
  className = "",
  cols = 3,
}: {
  children: ReactNode;
  className?: string;
  cols?: 2 | 3 | 4;
}) {
  const colsClass =
    cols === 2
      ? "sm:grid-cols-2"
      : cols === 4
        ? "sm:grid-cols-2 lg:grid-cols-4"
        : "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <div className={`grid grid-cols-1 gap-6 ${colsClass} ${className}`}>
      {children}
    </div>
  );
}

/** Card: white surface, subtle border, soft shadow, 16px radius, hover lift. */
export function Card({
  children,
  className = "",
  interactive = false,
}: {
  children: ReactNode;
  className?: string;
  /** Adds the hover lift for clickable cards. */
  interactive?: boolean;
}) {
  return (
    <div
      className={[
        "rounded-card border border-border bg-surface shadow-[0_1px_3px_rgba(32,43,60,0.06)]",
        interactive
          ? "transition-[transform,box-shadow] duration-[220ms] ease-[var(--ease-out-soft)] hover:-translate-y-1 hover:shadow-[0_6px_16px_rgba(32,43,60,0.10)]"
          : "",
        className,
      ].join(" ")}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-col gap-1 p-6 pb-0 ${className}`}>{children}</div>;
}

export function CardContent({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`p-6 ${className}`}>{children}</div>;
}

export function CardFooter({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`flex items-center gap-3 border-t border-border px-6 py-4 ${className}`}>
      {children}
    </div>
  );
}

/** Horizontal divider with subtle border colour. */
export function Divider({ className = "" }: { className?: string }) {
  return <hr className={`border-border ${className}`} />;
}
