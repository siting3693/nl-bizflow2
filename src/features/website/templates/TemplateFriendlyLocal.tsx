"use client";

import type { WebsiteConfiguration } from "@/types/website";
import type { WebsiteServiceView } from "@/types/services";
import { LogoMark, WebsiteFooter, placeholderImage } from "../shared";

/**
 * Template C — Friendly & Local.
 * Approachable stacked layout, big readable sections, prominent contact
 * info. Targeted at home, repair and cleaning services.
 */
export function TemplateFriendlyLocal({
  config,
  services: servicesData = [],
}: {
  config: WebsiteConfiguration;
  services?: WebsiteServiceView[];
}) {
  const { businessInfo: info, heroSection: hero, aboutSection: about, servicesSection: services } = config;
  return (
    <div className="min-h-full bg-[var(--w-bg)] font-[family-name:var(--w-font-body)] text-[#27332b]">
      {/* Navigation — friendly top bar with big CTA */}
      <nav className="flex flex-wrap items-center justify-between gap-3 bg-[var(--w-primary)] px-6 py-4 text-white">
        <div className="flex items-center gap-3">
          <LogoMark config={config} />
          <span className="font-[family-name:var(--w-font-heading)] text-lg font-bold">{info.name}</span>
        </div>
        <div className="flex items-center gap-4 text-sm font-semibold">
          {services.visible ? <a href="#services" className="hover:underline">Services</a> : null}
          {config.contactSection.visible ? <a href="#contact" className="hover:underline">Contact</a> : null}
          {hero.ctaVisible && info.contactPhone ? (
            <a
              href={`tel:${info.contactPhone.replace(/\s+/g, "")}`}
              className="rounded-[var(--w-btn-radius)] bg-[var(--w-accent)] px-4 py-2 text-[#26150a]"
            >
              Call {info.contactPhone}
            </a>
          ) : null}
        </div>
      </nav>

      {/* Hero — friendly stacked banner with badge, no side columns */}
      <header className="px-6 pb-10 pt-12 text-center">
        <span className="mb-4 inline-block rounded-full bg-[var(--w-accent)]/20 px-4 py-1 text-sm font-semibold text-[var(--w-primary)]">
          {info.address ? `Serving ${info.address.split(",").slice(-2).join(",").trim()}` : "Your local service provider"}
        </span>
        <h1 className="mx-auto max-w-3xl font-[family-name:var(--w-font-heading)] text-4xl font-extrabold leading-tight sm:text-5xl">
          {hero.heading}
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-[#4c5a50]">{hero.description}</p>
        {hero.ctaVisible ? (
          <div className="mt-6 flex justify-center">
            <a
              href="#contact"
              className="inline-flex h-12 items-center rounded-[var(--w-btn-radius)] bg-[var(--w-accent)] px-8 font-[family-name:var(--w-font-heading)] text-lg font-bold text-[#26150a] shadow-sm transition-transform duration-200 hover:-translate-y-0.5"
            >
              {hero.ctaText}
            </a>
          </div>
        ) : null}
        {/* eslint-disable-next-line @next/next/no-img-element -- data-URI placeholder or same-origin asset */}
        <img
          src={hero.imageUrl ?? placeholderImage("Add a photo of your work", "hero-f")}
          alt={hero.heading}
          className="mx-auto mt-10 aspect-[21/9] w-full max-w-4xl rounded-2xl border-2 border-black/10 object-cover"
        />
      </header>

      {/* About — friendly speech-bubble style band */}
      {about.visible ? (
        <section id="about" className="border-y-2 border-black/5 bg-white px-6 py-12">
          <div className="mx-auto flex max-w-3xl flex-col items-center gap-4 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--w-accent)]/25 text-2xl" aria-hidden="true">👋</span>
            <h2 className="font-[family-name:var(--w-font-heading)] text-3xl font-bold">{about.title}</h2>
            <p className="text-lg leading-relaxed text-[#4c5a50]">{about.body}</p>
            {about.imageUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element -- same-origin asset */
              <img src={about.imageUrl} alt={about.title} className="mt-4 aspect-[3/2] w-full max-w-lg rounded-xl border-2 border-black/10 object-cover" />
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Services — bold numbered list, very readable */}
      {services.visible ? (
        <section id="services" className="mx-auto max-w-3xl px-6 py-14">
          <h2 className="text-center font-[family-name:var(--w-font-heading)] text-3xl font-bold">{services.heading}</h2>
          <p className="mt-2 text-center text-[#4c5a50]">{services.intro}</p>
          {servicesData.length > 0 ? (
            <ol className="mt-8 flex flex-col gap-4">
              {servicesData.map((service, idx) => (
                <li key={service.serviceId} className="flex items-center gap-4 rounded-xl border-2 border-black/10 bg-white p-5">
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--w-btn-radius)] bg-[var(--w-primary)] font-[family-name:var(--w-font-heading)] font-bold text-white"
                  >
                    {idx + 1}
                  </span>
                  <div>
                    <h3 className="font-[family-name:var(--w-font-heading)] font-semibold">{service.name}</h3>
                    {service.description ? <p className="text-sm text-[#4c5a50]">{service.description}</p> : null}
                    {service.hasRequestForm ? (
                      <span className="text-sm font-medium text-[var(--w-primary)]">Request form available</span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <ol className="mt-8 flex flex-col gap-4">
              {[1, 2, 3].map((n) => (
                <li key={n} className="flex items-center gap-4 rounded-xl border-2 border-black/10 bg-white p-5">
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--w-btn-radius)] bg-[var(--w-primary)] font-[family-name:var(--w-font-heading)] font-bold text-white"
                  >
                    {n}
                  </span>
                  <div>
                    <h3 className="font-[family-name:var(--w-font-heading)] font-semibold">Service {n}</h3>
                    <p className="text-sm text-[#4c5a50]">Details appear here once service management is available.</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}

      {/* Contact — big friendly card */}
      {config.contactSection.visible ? (
        <section id="contact" className="px-6 pb-14">
          <div className="mx-auto max-w-3xl rounded-2xl border-2 border-[var(--w-accent)]/40 bg-white p-8 text-center shadow-sm">
            <h2 className="font-[family-name:var(--w-font-heading)] text-3xl font-bold">{config.contactSection.heading}</h2>
            <p className="mt-2 text-[#4c5a50]">{config.contactSection.description}</p>
            <ul className="mt-6 flex flex-col items-center gap-2 text-lg font-medium text-[var(--w-primary)]">
              {config.contactSection.showEmail && info.contactEmail ? <li>{info.contactEmail}</li> : null}
              {config.contactSection.showPhone && info.contactPhone ? <li>{info.contactPhone}</li> : null}
              {config.contactSection.showAddress && info.address ? <li>{info.address}</li> : null}
            </ul>
          </div>
        </section>
      ) : null}

      <WebsiteFooter config={config} />
    </div>
  );
}
