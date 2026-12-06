"use client";

import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { BrandLink } from "@/components/shared/Brand";
import { Button } from "@/components/ui/button";
import { Inline } from "@/components/ui/layout";

const SECTION_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#why", label: "Why NL BizFlow" },
] as const;

/**
 * Sticky marketing navbar. Anchor links smooth-scroll to page sections;
 * Sign In / Get Started navigate to honest placeholder routes (no fake auth).
 */
export function Navbar() {
  const [open, setOpen] = useState(false);

  // Close the mobile menu when the viewport grows past the breakpoint.
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const onChange = () => media.matches && setOpen(false);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-warm-white/90 backdrop-blur">
      <nav
        aria-label="Main navigation"
        className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8"
      >
        <BrandLink />

        <div className="hidden items-center gap-8 md:flex">
          {SECTION_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="font-heading text-sm font-semibold text-foreground/80 transition-colors duration-[180ms] hover:text-navy"
            >
              {link.label}
            </a>
          ))}
        </div>

        <Inline gap={3} className="hidden md:flex">
          <a
            href="/sign-in"
            className="font-heading text-sm font-semibold text-foreground/80 transition-colors duration-[180ms] hover:text-navy"
          >
            Sign In
          </a>
          <a href="/get-started">
            <Button size="sm">Get Started</Button>
          </a>
        </Inline>

        <button
          type="button"
          className="rounded-button p-2 text-navy transition-colors duration-[150ms] hover:bg-surface-muted md:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? (
            <X aria-hidden="true" className="h-5 w-5" />
          ) : (
            <Menu aria-hidden="true" className="h-5 w-5" />
          )}
        </button>
      </nav>

      {open ? (
        <div
          id="mobile-nav"
          className="border-t border-border bg-warm-white px-4 py-4 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {SECTION_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-button px-3 py-2.5 font-heading text-sm font-semibold text-foreground transition-colors duration-[150ms] hover:bg-surface-muted"
              >
                {link.label}
              </a>
            ))}
            <div className="my-2 border-t border-border" />
            <a
              href="/sign-in"
              onClick={() => setOpen(false)}
              className="rounded-button px-3 py-2.5 font-heading text-sm font-semibold text-foreground transition-colors duration-[150ms] hover:bg-surface-muted"
            >
              Sign In
            </a>
            <a href="/get-started" onClick={() => setOpen(false)} className="mt-1">
              <Button className="w-full">Get Started</Button>
            </a>
          </div>
        </div>
      ) : null}
    </header>
  );
}
