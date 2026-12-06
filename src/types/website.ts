/**
 * Website configuration domain (Phase 6).
 *
 * One website configuration per business: businesses/{businessId}/website/configuration.
 * Status is draft-only in Phase 6 — publishing arrives in Phase 7, so no
 * published state exists yet.
 */

export type TemplateId = "modern-professional" | "elegant-minimal" | "friendly-local";

export interface WebsiteBusinessInfo {
  name: string;
  description: string;
  logoUrl: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
}

export interface WebsiteHeroSection {
  heading: string;
  description: string;
  imageUrl: string | null;
  ctaText: string;
  ctaVisible: boolean;
}

export interface WebsiteAboutSection {
  title: string;
  body: string;
  imageUrl: string | null;
  visible: boolean;
}

export interface WebsiteServicesSection {
  heading: string;
  intro: string;
  visible: boolean;
}

export interface WebsiteContactSection {
  heading: string;
  description: string;
  showEmail: boolean;
  showPhone: boolean;
  showAddress: boolean;
  visible: boolean;
}

export interface WebsiteFooterSection {
  description: string;
  socialLinks: { label: string; url: string }[];
}

export interface WebsiteTheme {
  /** Controlled palette presets; custom hex allowed but validated server-side. */
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  fontPairing: "jakarta-inter" | "georgia-inter" | "system-inter";
  buttonStyle: "rounded" | "soft" | "square";
}

export interface WebsiteConfiguration {
  templateId: TemplateId | null;
  status: "draft" | "saved";
  businessInfo: WebsiteBusinessInfo;
  heroSection: WebsiteHeroSection;
  aboutSection: WebsiteAboutSection;
  servicesSection: WebsiteServicesSection;
  contactSection: WebsiteContactSection;
  footerSection: WebsiteFooterSection;
  theme: WebsiteTheme;
  createdAt: number;
  updatedAt: number;
  lastSavedAt: number | null;
}

/** Template registry metadata (gallery cards, defaults). Server-side source of truth. */
export interface TemplateMeta {
  id: TemplateId;
  name: string;
  description: string;
  categories: string[];
  defaultTheme: WebsiteTheme;
}
