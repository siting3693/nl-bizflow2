"use client";

/**
 * Client-side website configuration actions (Phase 6). Presentation plumbing
 * only — the server re-verifies membership and validates every field.
 */

function readCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((c) => c.startsWith("nlbf_csrf="));
  return match ? decodeURIComponent(match.split("=")[1]) : null;
}

async function request(
  path: string,
  method: "GET" | "POST",
  body?: unknown
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const csrfToken = readCsrfCookie();
  if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
  const response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: response.ok, status: response.status, data };
}

export interface WebsiteTemplateMeta {
  id: string;
  name: string;
  description: string;
  categories: string[];
  defaultTheme: {
    primaryColor: string;
    accentColor: string;
    backgroundColor: string;
    fontPairing: "jakarta-inter" | "georgia-inter" | "system-inter";
    buttonStyle: "rounded" | "soft" | "square";
  };
}

export type WebsiteConfig = Record<string, unknown> & {
  templateId: string | null;
  status: "draft" | "saved";
};

export async function fetchWebsiteConfig(
  businessId: string
): Promise<{ ok: boolean; configuration: WebsiteConfig | null; error?: string }> {
  try {
    const result = await request(`/api/owner/businesses/${encodeURIComponent(businessId)}/website`, "GET");
    if (!result.ok) return { ok: false, configuration: null, error: (result.data.error as string) ?? "Could not load the website configuration." };
    return { ok: true, configuration: (result.data.configuration as WebsiteConfig) ?? null };
  } catch {
    return { ok: false, configuration: null, error: "Network problem. Could not load the website configuration." };
  }
}

export async function fetchTemplates(): Promise<{ ok: boolean; templates: WebsiteTemplateMeta[]; error?: string }> {
  try {
    const result = await request(
      `/api/owner/businesses/_/website?mode=templates`,
      "GET"
    );
    if (!result.ok) return { ok: false, templates: [], error: (result.data.error as string) ?? "Could not load templates." };
    return { ok: true, templates: (result.data.templates as WebsiteTemplateMeta[]) ?? [] };
  } catch {
    return { ok: false, templates: [], error: "Network problem. Could not load templates." };
  }
}

export async function selectTemplate(
  businessId: string,
  templateId: string
): Promise<{ ok: boolean; configuration?: WebsiteConfig; error?: string }> {
  const result = await request(`/api/owner/businesses/${encodeURIComponent(businessId)}/website`, "POST", {
    action: "select-template",
    templateId,
  });
  if (!result.ok) return { ok: false, error: (result.data.error as string) ?? "Template selection failed." };
  return { ok: true, configuration: result.data.configuration as WebsiteConfig };
}

export async function saveDraft(
  businessId: string,
  configuration: Record<string, unknown>
): Promise<{ ok: boolean; configuration?: WebsiteConfig; error?: string }> {
  const result = await request(`/api/owner/businesses/${encodeURIComponent(businessId)}/website`, "POST", {
    action: "save",
    configuration,
  });
  if (!result.ok) return { ok: false, error: (result.data.error as string) ?? "Saving failed. Your unsaved changes are preserved." };
  return { ok: true, configuration: result.data.configuration as WebsiteConfig };
}

/* ── Phase 7: publishing ──────────────────────────────────────── */

export interface PublishingStatus {
  publishStatus: "unpublished" | "published";
  publishedVersionId: string | null;
  publishedAt: number | null;
  publishedBy: string | null;
  hasUnpublishedChanges: boolean;
  hasServiceChanges: boolean;
}

export async function fetchPublishingStatus(
  businessId: string
): Promise<{ ok: boolean; publishing?: PublishingStatus; error?: string }> {
  try {
    const response = await request2(`/api/owner/businesses/${encodeURIComponent(businessId)}/website/publishing`, "GET");
    if (!response.ok) return { ok: false, error: (response.data.error as string) ?? "Could not load publishing status." };
    return { ok: true, publishing: response.data.publishing as PublishingStatus };
  } catch {
    return { ok: false, error: "Network problem. Could not load publishing status." };
  }
}

async function request2(
  path: string,
  method: "GET" | "POST",
  body?: unknown
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const csrfToken = readCsrfCookie();
  if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
  const response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: response.ok, status: response.status, data };
}

export async function publishWebsite(
  businessId: string
): Promise<{ ok: boolean; versionId?: string; error?: string }> {
  try {
    const result = await request2(`/api/owner/businesses/${encodeURIComponent(businessId)}/website/publishing`, "POST", { action: "publish" });
    if (!result.ok) return { ok: false, error: (result.data.error as string) ?? "Publishing failed. The current published website is unchanged." };
    return { ok: true, versionId: result.data.versionId as string };
  } catch {
    return { ok: false, error: "Network problem. Publishing failed — please try again." };
  }
}

export async function unpublishWebsite(
  businessId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const result = await request2(`/api/owner/businesses/${encodeURIComponent(businessId)}/website/publishing`, "POST", { action: "unpublish" });
    if (!result.ok) return { ok: false, error: (result.data.error as string) ?? "Unpublishing failed. Please try again." };
    return { ok: true };
  } catch {
    return { ok: false, error: "Network problem. Unpublishing failed — please try again." };
  }
}
