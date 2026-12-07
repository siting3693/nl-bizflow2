"use client";

/**
 * Client-side service management actions (Phase 8). Presentation plumbing
 * only — the server re-verifies membership and validates every field.
 */

import type { ServiceFormField, ServiceRecord, ServiceStatus } from "@/types/services";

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

function serviceFromData(data: Record<string, unknown>): ServiceRecord | undefined {
  return data.service as ServiceRecord | undefined;
}

export async function fetchServices(
  businessId: string
): Promise<{ ok: boolean; services: ServiceRecord[]; error?: string }> {
  try {
    const result = await request(`/api/owner/businesses/${encodeURIComponent(businessId)}/services`, "GET");
    if (!result.ok) {
      return { ok: false, services: [], error: (result.data.error as string) ?? "Could not load services." };
    }
    return { ok: true, services: (result.data.services as ServiceRecord[]) ?? [] };
  } catch {
    return { ok: false, services: [], error: "Network problem. Could not load services." };
  }
}

async function postAction(
  businessId: string,
  body: Record<string, unknown>
): Promise<{ ok: boolean; service?: ServiceRecord; services?: ServiceRecord[]; versionId?: string; error?: string }> {
  try {
    const result = await request(
      `/api/owner/businesses/${encodeURIComponent(businessId)}/services`,
      "POST",
      body
    );
    if (!result.ok) {
      return { ok: false, error: (result.data.error as string) ?? "The action failed. Please try again." };
    }
    return {
      ok: true,
      service: serviceFromData(result.data),
      services: result.data.services as ServiceRecord[] | undefined,
      versionId: result.data.versionId as string | undefined,
    };
  } catch {
    return { ok: false, error: "Network problem. Please try again." };
  }
}

export function createService(
  businessId: string,
  name: string,
  description: string,
  summary?: string,
  category?: string
) {
  return postAction(businessId, {
    action: "create",
    name,
    description,
    ...(summary ? { summary } : {}),
    ...(category ? { category } : {}),
  });
}

export function updateService(
  businessId: string,
  serviceId: string,
  name: string,
  description: string,
  summary?: string,
  category?: string
) {
  return postAction(businessId, {
    action: "update",
    serviceId,
    name,
    description,
    ...(summary ? { summary } : {}),
    ...(category ? { category } : {}),
  });
}

export function setServiceStatus(businessId: string, serviceId: string, status: ServiceStatus) {
  return postAction(businessId, { action: "set-status", serviceId, status });
}

export function reorderServices(businessId: string, serviceIds: string[]) {
  return postAction(businessId, { action: "reorder", serviceIds });
}

export function saveServiceForm(
  businessId: string,
  serviceId: string,
  fields: ServiceFormField[],
  formMeta?: { formTitle?: string; formDescription?: string; formSubmitLabel?: string }
) {
  return postAction(businessId, { action: "save-form", serviceId, fields, ...formMeta });
}
