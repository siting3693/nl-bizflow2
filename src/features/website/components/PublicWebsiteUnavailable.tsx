import Link from "next/link";

export default function PublicWebsiteUnavailable() {
  /**
   * Neutral public-facing unavailable page. Rendered for every
   * "cannot serve" condition (unknown slug, deleted business, unpublished,
   * missing snapshot). Deliberately identical in all cases so no private
   * information or business existence is leaked.
   */
  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white px-4">
      <div className="flex max-w-md flex-col items-center gap-4 rounded-card border border-border bg-surface px-8 py-12 text-center shadow-[0_8px_24px_rgba(32,43,60,0.08)]">
        <span
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-navy-soft font-heading text-lg font-bold text-navy"
        >
          B
        </span>
        <h1 className="font-heading text-xl font-bold text-navy">This website is not available</h1>
        <p className="text-[0.9375rem] text-muted-foreground">
          The website you are looking for is not available right now. It may not exist, or the business
          may not have a website published at this address.
        </p>
        <Link
          href="/"
          className="mt-2 inline-flex h-10 items-center rounded-button bg-primary px-4 font-heading text-[0.9375rem] font-semibold text-navy transition-colors duration-[180ms] hover:bg-primary-hover"
        >
          Go to NL BizFlow
        </Link>
      </div>
    </main>
  );
}
