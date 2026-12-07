import type {
  TemplateId,
  WebsiteConfiguration,
  WebsiteTheme,
} from "@/types/website";
import type { WebsiteServiceView } from "@/types/services";
import { TemplateModernProfessional } from "./templates/TemplateModernProfessional";
import { TemplateElegantMinimal } from "./templates/TemplateElegantMinimal";
import { TemplateFriendlyLocal } from "./templates/TemplateFriendlyLocal";

/**
 * Template rendering system (Phase 6). One render entry point used by BOTH
 * the authenticated builder preview and (in Phase 7) the public website —
 * the same components, so the preview never diverges from the real site.
 */

export const FONT_STACKS: Record<WebsiteTheme["fontPairing"], { heading: string; body: string }> = {
  "jakarta-inter": {
    heading: "var(--font-plus-jakarta-sans), 'Segoe UI', Arial, sans-serif",
    body: "var(--font-inter), 'Segoe UI', Arial, sans-serif",
  },
  "georgia-inter": {
    heading: "Georgia, 'Times New Roman', serif",
    body: "var(--font-inter), 'Segoe UI', Arial, sans-serif",
  },
  "system-inter": {
    heading: "system-ui, 'Segoe UI', Arial, sans-serif",
    body: "var(--font-inter), 'Segoe UI', Arial, sans-serif",
  },
};

export const BUTTON_RADII: Record<WebsiteTheme["buttonStyle"], string> = {
  rounded: "9999px",
  soft: "12px",
  square: "4px",
};

/** Validate-safe inline theme values (hex colours are validated server-side). */
export function themeVars(theme: WebsiteTheme): React.CSSProperties {
  const fonts = FONT_STACKS[theme.fontPairing] ?? FONT_STACKS["jakarta-inter"];
  return {
    ["--w-primary" as string]: theme.primaryColor,
    ["--w-accent" as string]: theme.accentColor,
    ["--w-bg" as string]: theme.backgroundColor,
    ["--w-font-heading" as string]: fonts.heading,
    ["--w-font-body" as string]: fonts.body,
    ["--w-btn-radius" as string]: BUTTON_RADII[theme.buttonStyle] ?? "12px",
  };
}

export function isTemplateId(value: string): value is TemplateId {
  return value === "modern-professional" || value === "elegant-minimal" || value === "friendly-local";
}

export function renderTemplate(
  config: WebsiteConfiguration,
  services: WebsiteServiceView[] = []
): React.ReactElement {
  switch (config.templateId) {
    case "elegant-minimal":
      return <TemplateElegantMinimal config={config} services={services} />;
    case "friendly-local":
      return <TemplateFriendlyLocal config={config} services={services} />;
    case "modern-professional":
    default:
      return <TemplateModernProfessional config={config} services={services} />;
  }
}

export { TemplateModernProfessional, TemplateElegantMinimal, TemplateFriendlyLocal };
