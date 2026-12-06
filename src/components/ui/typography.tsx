import type { ElementType, ReactNode } from "react";

/**
 * Typography components built on the Plus Jakarta Sans (headings) / Inter
 * (body) pair. Weights follow the design-system hierarchy: page ~700,
 * section ~600, body ~400–450, labels/buttons ~600.
 */

export function PageHeading({
  children,
  className = "",
  as: Tag = "h1",
}: {
  children: ReactNode;
  className?: string;
  as?: "h1" | "h2";
}) {
  return (
    <Tag
      className={`font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl ${className}`}
    >
      {children}
    </Tag>
  );
}

export function SectionHeading({
  children,
  className = "",
  as: Tag = "h2",
}: {
  children: ReactNode;
  className?: string;
  as?: "h2" | "h3" | "h4";
}) {
  return (
    <Tag
      className={`font-heading text-xl font-semibold tracking-tight text-foreground ${className}`}
    >
      {children}
    </Tag>
  );
}

export function Text({
  children,
  className = "",
  as: Tag = "p",
  size = "base",
}: {
  children: ReactNode;
  className?: string;
  as?: ElementType;
  size?: "sm" | "base" | "lg";
}) {
  const sizeClass =
    size === "sm" ? "text-sm" : size === "lg" ? "text-lg" : "text-[0.9375rem]";
  return <Tag className={`text-foreground ${sizeClass} ${className}`}>{children}</Tag>;
}

/** Muted secondary text. */
export function MutedText({
  children,
  className = "",
  as: Tag = "p",
  size = "base",
}: {
  children: ReactNode;
  className?: string;
  as?: ElementType;
  size?: "sm" | "base";
}) {
  const sizeClass = size === "sm" ? "text-sm" : "text-[0.9375rem]";
  return (
    <Tag className={`text-muted-foreground ${sizeClass} ${className}`}>{children}</Tag>
  );
}

/** Form/control label — always pair with an input via htmlFor/id. */
export function Label({
  children,
  className = "",
  htmlFor,
  required = false,
}: {
  children: ReactNode;
  className?: string;
  htmlFor?: string;
  required?: boolean;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={`font-heading text-sm font-semibold text-foreground ${className}`}
    >
      {children}
      {required ? (
        <span aria-hidden="true" className="ml-0.5 text-danger">
          *
        </span>
      ) : null}
    </label>
  );
}
