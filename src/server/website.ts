import "server-only";
import { z } from "zod";
import {
  type TemplateId,
  type WebsiteConfiguration,
} from "@/types/website";
import { COLLECTIONS } from "@/types/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireBusinessMembership } from "@/server/business";

/**
 * Server-side website configuration service (Phase 6).
 *
 * Storage: subcollection document businesses/{businessId}/website/configuration.
 * Every operation re-verifies session-derived membership via
 * requireBusinessMembership (which also enforces an active owner profile and
 * rejects deleted businesses for mutating operations).
 */

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const TEMPLATE_IDS = [
  "modern-professional",
  "elegant-minimal",
  "friendly-local",
] as const satisfies readonly TemplateId[];

const FONT_PAIRINGS = ["jakarta-inter", "georgia-inter", "system-inter"] as const;
const BUTTON_STYLES = ["rounded", "soft", "square"] as const;

/**
 * Plain-text only content: strips HTML tags and control characters but
 * PRESERVES newlines (multi-line descriptions are valid) and all Unicode
 * text (emoji, accents, CJK). Rendered exclusively as React children —
 * never injected as HTML — so stored XSS remains impossible.
 */
function safeText(max: number, required = false) {
  return z
    .string()
    .transform((v) =>
      v
        .replace(/<[^>]*>/g, "")
        // strip control chars (except \n and \r) and tabs
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\t]/g, "")
        .replace(/\r\n/g, "\n")
        .trim()
    )
    .refine((v) => !required || v.length > 0, "This field is required.")
    .refine((v) => v.length <= max, `Must be at most ${max} characters.`);
}

/** Uploaded asset URLs must point at our own Storage path (no arbitrary hotlinks). */
const assetUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (v) => v === "" || v === null || /^\/api\/owner\/businesses\/[A-Za-z0-9_-]+\/website\/assets\/[A-Za-z0-9._-]+$/.test(v),
    "Invalid asset reference."
  )
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

export const websiteConfigSchema = z.object({
  templateId: z.enum(TEMPLATE_IDS),
  businessInfo: z.object({
    name: safeText(100, true),
    description: safeText(600),
    logoUrl: assetUrl,
    contactEmail: z.string().trim().max(200).email("Enter a valid email address.").or(z.literal("")).transform(v => v || null).nullable().optional(),
    contactPhone: z.string().trim().max(30).regex(/^$|^[+()\-.\s\d]+$/, "Enter a valid phone number.").transform(v => v || null).nullable().optional(),
    address: safeText(200).nullable().optional(),
  }),
  heroSection: z.object({
    heading: safeText(120, true),
    description: safeText(400),
    imageUrl: assetUrl,
    ctaText: safeText(40),
    ctaVisible: z.boolean(),
  }),
  aboutSection: z.object({
    title: safeText(80, true),
    body: safeText(1500),
    imageUrl: assetUrl,
    visible: z.boolean(),
  }),
  servicesSection: z.object({
    heading: safeText(80, true),
    intro: safeText(400),
    visible: z.boolean(),
  }),
  contactSection: z.object({
    heading: safeText(80, true),
    description: safeText(400),
    showEmail: z.boolean(),
    showPhone: z.boolean(),
    showAddress: z.boolean(),
    visible: z.boolean(),
  }),
  footerSection: z.object({
    description: safeText(300),
    socialLinks: z
      .array(
        z.object({
          label: safeText(40, true),
          url: z
            .string()
            .trim()
            .max(300)
            .refine((v) => /^https?:\/\/[^\s]+\.[^\s]+$/.test(v), "Social links must be valid http(s) URLs."),
        })
      )
      .max(6),
  }),
  theme: z.object({
    primaryColor: z.string().regex(HEX_COLOR, "Use a #rrggbb colour."),
    accentColor: z.string().regex(HEX_COLOR, "Use a #rrggbb colour."),
    backgroundColor: z.string().regex(HEX_COLOR, "Use a #rrggbb colour."),
    fontPairing: z.enum(FONT_PAIRINGS),
    buttonStyle: z.enum(BUTTON_STYLES),
  }),
});

export type WebsiteConfigInput = z.infer<typeof websiteConfigSchema>;

export class WebsiteConfigError extends Error {
  constructor(
    message: string,
    public readonly status: number = 400
  ) {
    super(message);
  }
}

function configDoc(businessId: string) {
  return getAdminDb()
    .collection(COLLECTIONS.businesses)
    .doc(businessId)
    .collection("website")
    .doc("configuration");
}

/** Initial content derived from the Phase 5 business record. */
function defaultConfig(
  business: { businessName: string; description: string | null; contactEmail: string | null; contactPhone: string | null; address: string | null; businessCategory: string },
  templateId: TemplateId | null
): WebsiteConfiguration {
  const now = Date.now();
  const name = business.businessName;
  return {
    templateId,
    status: "draft",
    businessInfo: {
      name,
      description: business.description ?? `${name} offers trusted, professional service.`,
      logoUrl: null,
      contactEmail: business.contactEmail ?? null,
      contactPhone: business.contactPhone ?? null,
      address: business.address ?? null,
    },
    heroSection: {
      heading: `Welcome to ${name}`,
      description: business.description ?? `Quality ${business.businessCategory.toLowerCase()} you can rely on. Get in touch today.`,
      imageUrl: null,
      ctaText: "Contact Us",
      ctaVisible: true,
    },
    aboutSection: {
      title: "About Us",
      body: `At ${name}, we take pride in delivering excellent service to every customer. Tell your story here.`,
      imageUrl: null,
      visible: true,
    },
    servicesSection: {
      heading: "Our Services",
      intro: "Service management arrives in an upcoming phase — describe your offering here in the meantime.",
      visible: true,
    },
    contactSection: {
      heading: "Get in Touch",
      description: "We would love to hear from you. Reach out using the details below.",
      showEmail: true,
      showPhone: true,
      showAddress: true,
      visible: true,
    },
    footerSection: {
      description: `${name} — professional service, personal care.`,
      socialLinks: [],
    },
    theme: { primaryColor: "#202B3C", accentColor: "#F5C542", backgroundColor: "#FFFCF4", fontPairing: "jakarta-inter", buttonStyle: "rounded" },
    createdAt: now,
    updatedAt: now,
    lastSavedAt: null,
  };
}

/**
 * Get the configuration. Returns null when none exists yet (owner has not
 * selected a template). Read access requires only membership + existing
 * business (archived businesses keep read-only access to their config).
 */
export async function getWebsiteConfiguration(
  ownerUid: string,
  businessId: string
): Promise<WebsiteConfiguration | null> {
  await requireBusinessMembership(ownerUid, businessId, false);
  const doc = await configDoc(businessId).get();
  if (!doc.exists) return null;
  return doc.data() as WebsiteConfiguration;
}

/**
 * Select a template. Creates the configuration on first selection using the
 * business's Phase 5 profile as initial content; switching templates later
 * preserves all custom content (only templateId changes) after confirmation
 * by the caller (the UI warns about layout impact).
 */
export async function selectWebsiteTemplate(
  ownerUid: string,
  businessId: string,
  templateId: TemplateId
): Promise<WebsiteConfiguration> {
  const { business } = await requireBusinessMembership(ownerUid, businessId); // active only
  if (!TEMPLATE_IDS.includes(templateId)) {
    throw new WebsiteConfigError("Unknown template.");
  }
  const ref = configDoc(businessId);
  const now = Date.now();
  const created = await getAdminDb().runTransaction(async (transaction) => {
    const doc = await transaction.get(ref);
    if (doc.exists) {
      // Preserve existing content; only swap the template.
      const existing = doc.data() as WebsiteConfiguration;
      transaction.update(ref, { templateId, status: "saved", updatedAt: now, lastSavedAt: now });
      return { ...existing, templateId, status: "saved" as const, updatedAt: now, lastSavedAt: now };
    }
    const fresh = defaultConfig(business, templateId);
    transaction.set(ref, fresh);
    return fresh;
  });
  return created;
}

/** Validate + persist a full configuration draft. Slug/template integrity enforced server-side. */
export async function saveWebsiteConfiguration(
  ownerUid: string,
  businessId: string,
  input: unknown
): Promise<WebsiteConfiguration> {
  await requireBusinessMembership(ownerUid, businessId); // active business only
  const parsed = websiteConfigSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new WebsiteConfigError(
      `Invalid website content: ${first?.path.join(".") ?? "form"} — ${first?.message ?? "validation failed"}`,
      400
    );
  }
  const ref = configDoc(businessId);
  const now = Date.now();
  const existingDoc = await ref.get();
  if (!existingDoc.exists) {
    throw new WebsiteConfigError("Select a template before saving content.", 409);
  }
  const existing = existingDoc.data() as WebsiteConfiguration;
  // templateId is managed exclusively by selectWebsiteTemplate; ignore client value drift.
  const merged: WebsiteConfiguration = {
    ...(parsed.data as unknown as WebsiteConfiguration),
    templateId: existing.templateId,
    status: "saved",
    createdAt: existing.createdAt,
    updatedAt: now,
    lastSavedAt: now,
  };
  // Preserve Phase 7 publishing metadata (publishStatus, publishedVersionId,
  // publishedAt, publishedBy) — draft saves must never touch the live pointer.
  const prev = existingDoc.data() as Record<string, unknown>;
  await ref.set(
    {
      ...merged,
      publishStatus: prev.publishStatus ?? "unpublished",
      publishedVersionId: prev.publishedVersionId ?? null,
      publishedAt: prev.publishedAt ?? null,
      publishedBy: prev.publishedBy ?? null,
    },
    { merge: true }
  );
  return merged;
}

/** Template registry (server-authoritative metadata for the gallery). */
export function listTemplates() {
  const themes = {
    modern: { primaryColor: "#202B3C", accentColor: "#F5C542", backgroundColor: "#FFFCF4", fontPairing: "jakarta-inter" as const, buttonStyle: "rounded" as const },
    elegant: { primaryColor: "#3C2E42", accentColor: "#C9A7A0", backgroundColor: "#FFFDF9", fontPairing: "georgia-inter" as const, buttonStyle: "soft" as const },
    friendly: { primaryColor: "#1F4E3D", accentColor: "#E69A45", backgroundColor: "#FFFBF0", fontPairing: "system-inter" as const, buttonStyle: "square" as const },
  };
  return [
    {
      id: "modern-professional" as const,
      name: "Modern Professional",
      description: "Clean, structured layout with strong typography and clear service presentation — ideal for consultants, agencies and professional services.",
      categories: ["Consulting", "IT & tech support", "Legal services", "Real estate services", "Other"],
      defaultTheme: themes.modern,
    },
    {
      id: "elegant-minimal" as const,
      name: "Elegant & Minimal",
      description: "Spacious, image-focused presentation with refined typography — made for beauty, photography and lifestyle services.",
      categories: ["Beauty & spa", "Photography & video", "Hair & grooming", "Tailoring & alterations"],
      defaultTheme: themes.elegant,
    },
    {
      id: "friendly-local" as const,
      name: "Friendly & Local",
      description: "Approachable and welcoming with easy-to-read service listings and prominent contact details — built for local and home services.",
      categories: ["Home improvement & repair", "Cleaning services", "Auto repair & maintenance", "Event services"],
      defaultTheme: themes.friendly,
    },
  ];
}
