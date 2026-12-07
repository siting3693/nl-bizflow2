"use client";

import type { WebsiteConfiguration } from "@/types/website";
import type { WebsiteServiceView } from "@/types/services";
import { LogoMark, WebsiteFooter, placeholderImage } from "../shared";

/**
 * Template B — Elegant & Minimal.
 * Spacious image-led layout, serif headings, refined palette. Targeted at
 * beauty, photography and lifestyle services.
 */
export function TemplateElegantMinimal({
  config,
  services: servicesData = [],
}: {
  config: WebsiteConfiguration;
  services?: WebsiteServiceView[];
}) {
  const { businessInfo: info, heroSection: hero, aboutSection: about, servicesSection: services } = config;
  return (
    <div className="min-h-full bg-[var(--w-bg)] font-[family-name:var(--w-font-body)] text-[#3a3440]">
      {/* Navigation — centred brand, minimal links below */}
      <nav className="flex flex-col items-center gap-4 px-6 pb-6 pt-10">
        <LogoMark config={config} />
        <span className="font-[family-name:var(--w-font-heading)] text-2xl font-medium tracking-wide">{info.name}</span>
        <ul className="flex gap-8 text-sm uppercase tracking-[0.2em] text-[#7a7284]">
          {about.visible ? <li><a href="#about" className="hover:text-[var(--w-primary)]">About</a></li> : null}
          {services.visible ? <li><a href="#services" className="hover:text-[var(--w-primary)]">Services</a></li> : null}
          {config.contactSection.visible ? <li><a href="#contact" className="hover:text-[var(--w-primary)]">Contact</a></li> : null}
        </ul>
      </nav>

      {/* Hero — full-bleed image with overlaid centred text */}
      <header className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element -- data-URI placeholder or same-origin asset */}
        <img
          src={hero.imageUrl ?? placeholderImage("Hero image", "hero-e")}
          alt={hero.heading}
          className="h-[70vh] min-h-[420px] w-full object-cover"
        />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-gradient-to-t from-black/45 via-black/20 to-black/10 px-6 text-center text-white">
          <h1 className="max-w-2xl font-[family-name:var(--w-font-heading)] text-4xl font-normal leading-snug sm:text-5xl">
            {hero.heading}
          </h1>
          <p className="max-w-xl text-lg text-white/90">{hero.description}</p>
          {hero.ctaVisible ? (
            <a
              href="#contact"
              className="inline-flex h-11 items-center rounded-[var(--w-btn-radius)] border border-white bg-white/10 px-8 font-[family-name:var(--w-font-heading)] tracking-wide text-white backdrop-blur-sm transition-colors hover:bg-white/20"
            >
              {hero.ctaText}
            </a>
          ) : null}
        </div>
      </header>

      {/* About — centred, spacious, no image-first hierarchy */}
      {about.visible ? (
        <section id="about" className="mx-auto max-w-2xl px-6 py-20 text-center">
          <p className="mb-2 text-xs uppercase text-[#a39aae]" style={{ letterSpacing: "0.3em" }}>
            {about.title}
          </p>
          <h2 className="mb-6 font-[family-name:var(--w-font-heading)] text-3xl font-normal">{about.title}</h2>
          <p className="whitespace-pre-line leading-loose text-[#5c5464]">{about.body}</p>
          {about.imageUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element -- same-origin asset */
            <img src={about.imageUrl} alt={about.title} className="mt-10 aspect-[16/9] w-full object-cover" />
          ) : null}
        </section>
      ) : null}

      {/* Services — elegant single-column list */}
      {services.visible ? (
        <section id="services" className="border-t border-black/5 px-6 py-20">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-[family-name:var(--w-font-heading)] text-3xl font-normal">{services.heading}</h2>
            <p className="mt-3 text-[#5c5464]">{services.intro}</p>
            {servicesData.length > 0 ? (
              <ul className="mt-10 flex flex-col divide-y divide-black/5">
                {servicesData.map((service) => (
                  <li key={service.serviceId} className="flex items-center justify-between py-5 text-left">
                    <span className="font-[family-name:var(--w-font-heading)] text-lg">{service.name}</span>
                    <span className="text-sm text-[#8b8494]">
                      {service.hasRequestForm ? "Request form available" : "Contact us"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="mt-10 flex flex-col divide-y divide-black/5">
                {[1, 2, 3].map((n) => (
                  <li key={n} className="flex items-center justify-between py-5 text-left">
                    <span className="font-[family-name:var(--w-font-heading)] text-lg">Service {n}</span>
                    <span className="text-sm text-[#8b8494]">Details coming soon</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}

      {/* Contact — soft accent panel */}
      {config.contactSection.visible ? (
        <section id="contact" className="bg-[var(--w-accent)]/15 px-6 py-16">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-[family-name:var(--w-font-heading)] text-3xl font-normal">{config.contactSection.heading}</h2>
            <p className="mt-3 text-[#5c5464]">{config.contactSection.description}</p>
            <ul className="mt-8 flex flex-col items-center gap-2 text-[0.9375rem] text-[var(--w-primary)]">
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
