import type { Metadata } from "next";
import { headers } from "next/headers";
import { getPublicWebsiteBySlug } from "@/server/publishing";
import { renderTemplate, themeVars } from "@/features/website/renderTemplate";
import PublicWebsiteUnavailable from "@/features/website/components/PublicWebsiteUnavailable";

/**
 * Public business website (Phase 7): /b/[businessSlug].
 *
 * No authentication. Resolves ONLY the currently published snapshot — never
 * the owner's draft. All unavailable conditions (unknown slug, deleted
 * business, never published, unpublished, missing snapshot) render the same
 * neutral "website not available" page so business existence is not leaked.
 */

async function baseUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}): Promise<Metadata> {
  const { businessSlug } = await params;
  const site = await getPublicWebsiteBySlug(businessSlug);
  if (!site) {
    return { title: "Website not available", robots: { index: false, follow: false } };
  }
  const info = site.configuration.businessInfo;
  const title = `${info.name}`;
  const description =
    info.description || site.configuration.heroSection.description || `Official website of ${info.name}.`;
  const origin = await baseUrl();
  return {
    title,
    description,
    alternates: { canonical: `${origin}/b/${businessSlug}` },
    openGraph: {
      title,
      description,
      url: `${origin}/b/${businessSlug}`,
      siteName: info.name,
      type: "website",
      images: info.logoUrl ? [{ url: info.logoUrl }] : undefined,
    },
    robots: { index: true, follow: true },
  };
}

export default async function BusinessWebsitePage({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}) {
  const { businessSlug } = await params;
  const site = await getPublicWebsiteBySlug(businessSlug);

  if (!site) {
    return <PublicWebsiteUnavailable />;
  }

  const { configuration } = site;
  const services = site.services.map((svc) => ({
    serviceId: svc.serviceId,
    name: svc.name,
    description: svc.description,
    hasRequestForm: Boolean(svc.formVersionId),
    formTitle: svc.formTitle,
    formDescription: svc.formDescription,
    formSubmitLabel: svc.formSubmitLabel,
    // Pre-Phase 9 snapshots have no pricing — treated as null downstream.
    pricing: svc.pricing ?? null,
  }));
  return (
    <div style={themeVars(configuration.theme)} className="min-h-screen">
      {renderTemplate(configuration, services)}
    </div>
  );
}
