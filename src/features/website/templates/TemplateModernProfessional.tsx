"use client";

import type { WebsiteConfiguration } from "@/types/website";
import type { WebsiteServiceView } from "@/types/services";
import { CtaButton, LogoMark, WebsiteFooter, placeholderImage } from "../shared";

/**
 * Template A — Modern Professional.
 * Clean structured layout, strong typography, clear service presentation,
 * prominent contact/booking CTAs. Targeted at consultants and agencies.
 */
export function TemplateModernProfessional({
  config,
  services: servicesData = [],
}: {
  config: WebsiteConfiguration;
  services?: WebsiteServiceView[];
}) {
  const { businessInfo: info, heroSection: hero, aboutSection: about, servicesSection: services } = config;
  return (
    <div
      className="min-h-full bg-[var(--w-bg)] font-[family-name:var(--w-font-body)] text-[#1f2630]"
      style={{}}
    >
      {/* Navigation — horizontal links bar */}
      <nav className="flex items-center justify-between border-b border-black/10 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <LogoMark config={config} />
          <span className="font-[family-name:var(--w-font-heading)] text-lg font-bold">{info.name}</span>
        </div>
        <ul className="hidden gap-6 text-sm font-medium sm:flex">
          {about.visible ? <li><a href="#about" className="hover:underline">About</a></li> : null}
          {services.visible ? <li><a href="#services" className="hover:underline">Services</a></li> : null}
          {config.contactSection.visible ? <li><a href="#contact" className="hover:underline">Contact</a></li> : null}
        </ul>
        {hero.ctaVisible ? (
          <a
            href="#contact"
            className="hidden h-9 items-center rounded-[var(--w-btn-radius)] bg-[var(--w-primary)] px-4 text-sm font-semibold text-white sm:inline-flex"
          >
            {hero.ctaText}
          </a>
        ) : null}
      </nav>

      {/* Hero — split layout: text left, image right */}
      <header className="mx-auto grid max-w-5xl gap-10 px-6 py-16 sm:grid-cols-2 sm:items-center">
        <div className="flex flex-col gap-5">
          <h1 className="font-[family-name:var(--w-font-heading)] text-4xl font-extrabold leading-tight sm:text-5xl">
            {hero.heading}
          </h1>
          <p className="text-lg text-[#4a5261]">{hero.description}</p>
          {hero.ctaVisible ? <div><CtaButton text={hero.ctaText} /></div> : null}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- data-URI placeholder or same-origin asset */}
        <img
          src={hero.imageUrl ?? placeholderImage("Add a hero image", "hero")}
          alt={hero.heading}
          className="aspect-[4/3] w-full rounded-2xl border border-black/10 object-cover shadow-sm"
        />
      </header>

      {/* About — two-column with image */}
      {about.visible ? (
        <section id="about" className="border-t border-black/10 bg-white">
          <div className="mx-auto grid max-w-5xl gap-10 px-6 py-16 sm:grid-cols-2 sm:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- data-URI placeholder or same-origin asset */}
            <img
              src={about.imageUrl ?? placeholderImage("About image", "about")}
              alt={about.title}
              className="order-2 aspect-[4/3] w-full rounded-2xl border border-black/10 object-cover sm:order-1"
            />
            <div className="order-1 flex flex-col gap-4 sm:order-2">
              <h2 className="font-[family-name:var(--w-font-heading)] text-3xl font-bold">{about.title}</h2>
              <p className="leading-relaxed text-[#4a5261]">{about.body}</p>
            </div>
          </div>
        </section>
      ) : null}

      {/* Services — card grid */}
      {services.visible ? (
        <section id="services" className="mx-auto max-w-5xl px-6 py-16">
          <h2 className="font-[family-name:var(--w-font-heading)] text-3xl font-bold">{services.heading}</h2>
          <p className="mt-2 max-w-2xl text-[#4a5261]">{services.intro}</p>
          {servicesData.length > 0 ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {servicesData.map((service) => (
                <div key={service.serviceId} className="rounded-xl border border-black/10 bg-white p-6 shadow-sm">
                  <div className="mb-3 h-2 w-10 rounded-full bg-[var(--w-accent)]" aria-hidden="true" />
                  <h3 className="font-[family-name:var(--w-font-heading)] font-semibold">{service.name}</h3>
                  {service.description ? (
                    <p className="mt-1 text-sm text-[#4a5261]">{service.description}</p>
                  ) : null}
                  {service.hasRequestForm ? (
                    <span className="mt-3 inline-flex text-xs font-medium text-[#4a5261]">
                      Request form available
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="rounded-xl border border-black/10 bg-white p-6 shadow-sm">
                  <div className="mb-3 h-2 w-10 rounded-full bg-[var(--w-accent)]" aria-hidden="true" />
                  <h3 className="font-[family-name:var(--w-font-heading)] font-semibold">Service {n}</h3>
                  <p className="mt-1 text-sm text-[#4a5261]">
                    Service details will appear here once service management is available.
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* Contact — navy band with details */}
      {config.contactSection.visible ? (
        <section id="contact" className="bg-[var(--w-primary)] px-6 py-14 text-white">
          <div className="mx-auto flex max-w-5xl flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-md">
              <h2 className="font-[family-name:var(--w-font-heading)] text-3xl font-bold">{config.contactSection.heading}</h2>
              <p className="mt-2 text-white/80">{config.contactSection.description}</p>
            </div>
            <ul className="flex flex-col gap-2 text-[0.9375rem] text-white/90">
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
