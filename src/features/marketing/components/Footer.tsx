import { BrandMark } from "@/components/shared/Brand";
import { Inline } from "@/components/ui/layout";

/**
 * Marketing footer. Only real links are included — no invented legal pages,
 * contact addresses or social accounts.
 */
export function Footer() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-10 md:flex-row md:justify-between">
          <div className="max-w-sm">
            <div className="flex items-center gap-2.5 font-heading text-lg font-bold tracking-tight text-navy">
              <BrandMark size={32} />
              NL BizFlow
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              A service business management platform that helps small service businesses
              create a professional website and manage their operations in one place.
            </p>
          </div>
          <nav aria-label="Footer navigation" className="flex flex-col gap-2">
            <p className="font-heading text-sm font-semibold text-foreground">Explore</p>
            <a href="#features" className="text-sm text-muted-foreground transition-colors hover:text-navy">
              Features
            </a>
            <a href="#how-it-works" className="text-sm text-muted-foreground transition-colors hover:text-navy">
              How It Works
            </a>
            <a href="#why" className="text-sm text-muted-foreground transition-colors hover:text-navy">
              Why NL BizFlow
            </a>
            <a href="/sign-in" className="text-sm text-muted-foreground transition-colors hover:text-navy">
              Sign In
            </a>
            <a href="/get-started" className="text-sm text-muted-foreground transition-colors hover:text-navy">
              Get Started
            </a>
          </nav>
        </div>
        <Inline gap={4} className="mt-10 border-t border-border pt-6">
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} NL BizFlow. All rights reserved.
          </p>
        </Inline>
      </div>
    </footer>
  );
}
