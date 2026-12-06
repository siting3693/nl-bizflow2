import { ROUTES } from "@/config/app";

/**
 * Simple geometric brand mark: navy rounded square with golden arrow-bolt,
 * paired with the wordmark. Deliberately original — not derived from any
 * existing brand logo.
 */
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="40" height="40" rx="11" fill="#202B3C" />
      <path
        d="M22.5 8 12 22h6.5L16.5 32 28 18h-7l1.5-10Z"
        fill="#F5C542"
        stroke="#F5C542"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BrandLink({
  href = ROUTES.home,
  size = 36,
  className = "",
}: {
  href?: string;
  size?: number;
  className?: string;
}) {
  return (
    <a
      href={href}
      className={`flex items-center gap-2.5 font-heading text-lg font-bold tracking-tight text-navy ${className}`}
    >
      <BrandMark size={size} />
      NL BizFlow
    </a>
  );
}
