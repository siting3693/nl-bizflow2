"use client";

import { Globe, Mail, MapPin, Phone } from "lucide-react";
import type { WebsiteConfiguration } from "@/types/website";
import type { WebsiteServiceView } from "@/types/services";
import { SUPPORTED_CURRENCIES } from "@/types/pricing";

/**
 * Shared helpers for the three website templates. All content is plain text
 * (stripped server-side) rendered as React children — no dangerouslySetInnerHTML
 * anywhere, so stored XSS cannot occur.
 */

export function placeholderImage(label: string, seed: string): string {
  // Deterministic gradient placeholder via inline SVG data URI — graceful
  // fallback when the owner has not uploaded an image.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8e4da"/><stop offset="1" stop-color="#c9c2b2"/></linearGradient></defs><rect width="800" height="500" fill="url(#g)"/><text x="50%" y="50%" font-family="Arial" font-size="28" fill="#6b6455" text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}#${seed}`;
}

export function ContactDetails({ config, variant }: { config: WebsiteConfiguration; variant: "light" | "dark" }) {
  const c = config.contactSection;
  const info = config.businessInfo;
  const color = variant === "light" ? "text-white/90" : "text-[var(--w-primary)]";
  const items = [
    c.showEmail && info.contactEmail ? { icon: Mail, text: info.contactEmail } : null,
    c.showPhone && info.contactPhone ? { icon: Phone, text: info.contactPhone } : null,
    c.showAddress && info.address ? { icon: MapPin, text: info.address } : null,
  ].filter(Boolean) as { icon: typeof Mail; text: string }[];

  if (items.length === 0) return null;
  return (
    <ul className={`flex flex-col gap-2 text-[0.9375rem] ${color}`}>
      {items.map(({ icon: Icon, text }) => (
        <li key={text} className="flex items-center gap-2 break-all">
          <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
          {text}
        </li>
      ))}
    </ul>
  );
}

export function LogoMark({ config }: { config: WebsiteConfiguration }) {
  if (config.businessInfo.logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- same-origin Storage asset
      <img src={config.businessInfo.logoUrl} alt={`${config.businessInfo.name} logo`} className="h-10 w-auto max-w-[160px] object-contain" />
    );
  }
  return (
    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--w-accent)] font-[family-name:var(--w-font-heading)] text-base font-bold text-[var(--w-primary)]">
      {config.businessInfo.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function WebsiteFooter({ config }: { config: WebsiteConfiguration }) {
  return (
    <footer className="border-t border-black/10 bg-[var(--w-primary)] px-6 py-10 text-white">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-md">
          <div className="mb-3 flex items-center gap-3">
            <LogoMark config={config} />
            <span className="font-[family-name:var(--w-font-heading)] font-semibold">{config.businessInfo.name}</span>
          </div>
          <p className="text-sm text-white/75">{config.footerSection.description}</p>
        </div>
        <div className="flex flex-col gap-3">
          <ContactDetails config={config} variant="light" />
          {config.footerSection.socialLinks.length > 0 ? (
            <ul className="flex flex-wrap gap-3 text-sm">
              {config.footerSection.socialLinks.map((link) => (
                <li key={link.url}>
                  <Globe aria-hidden="true" className="mr-1 inline h-3.5 w-3.5" />
                  {link.label}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </footer>
  );
}

export function CtaButton({ text, href = "#contact" }: { text: string; href?: string }) {
  return (
    <a
      href={href}
      className="inline-flex h-11 items-center rounded-[var(--w-btn-radius)] bg-[var(--w-accent)] px-6 font-[family-name:var(--w-font-heading)] font-semibold text-[#1c2410] transition-[transform,filter] duration-200 hover:brightness-105"
    >
      {text}
    </a>
  );
}

/**
 * Service cards rendered from the published services snapshot (Phase 8).
 * When no services exist the templates keep their Phase 6 placeholder cards,
 * so pre-Phase 8 snapshots continue to render unchanged.
 */
export function ServiceCards({ services }: { services: WebsiteServiceView[] }) {
  if (services.length === 0) return null;
  return (
    <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {services.map((service) => (
        <article
          key={service.serviceId}
          className="flex flex-col rounded-xl border border-black/10 bg-white p-6 shadow-sm"
        >
          <div className="mb-3 h-2 w-10 rounded-full bg-[var(--w-accent)]" aria-hidden="true" />
          <h3 className="font-[family-name:var(--w-font-heading)] font-semibold">{service.name}</h3>
          {service.description ? (
            <p className="mt-1 text-sm text-[#4a5261]">{service.description}</p>
          ) : null}
          <div className="mt-3 flex flex-col gap-1">
            <ServicePrice pricing={service.pricing ?? null} />
            <span
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground"
              aria-hidden="true"
            >
              {service.hasRequestForm ? "Request form available" : "Contact us for details"}
            </span>
          </div>
        </article>
      ))}
    </div>
  );
}

/** Published-price line for a service card (Phase 9, all four modes). */
export function ServicePrice({
  pricing,
}: {
  pricing: { mode: "fixed" | "starting" | "dynamic" | "quote"; currency: string; fixedAmount?: number } | null;
}) {
  if (!pricing) return null;
  const info = SUPPORTED_CURRENCIES[pricing.currency] ?? SUPPORTED_CURRENCIES.MYR;
  const money = (minor: number) => {
    const whole = Math.floor(minor / 10 ** info.decimalDigits);
    const frac = minor % 10 ** info.decimalDigits;
    const fraction = info.decimalDigits > 0 ? "." + String(frac).padStart(info.decimalDigits, "0") : "";
    return `${info.symbol}${whole.toLocaleString()}${fraction}`;
  };
  switch (pricing.mode) {
    case "fixed":
      return <p className="font-[family-name:var(--w-font-heading)] text-lg font-semibold">{pricing.fixedAmount !== undefined ? money(pricing.fixedAmount) : "—"}</p>;
    case "starting":
      return <p className="font-[family-name:var(--w-font-heading)] text-lg font-semibold">From {pricing.fixedAmount !== undefined ? money(pricing.fixedAmount) : "—"}</p>;
    case "dynamic":
      return <p className="text-sm text-[#4a5261]">Price depends on your requirements — request a quote below.</p>;
    case "quote":
      return <p className="text-sm text-[#4a5261]">Request a Quote</p>;
  }
}
