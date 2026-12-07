"use client";

/**
 * Client-side business actions (Phase 5). All privileged operations go
 * through /api/owner/* which re-verifies the session, owner profile and
 * business membership server-side. Nothing here is an authorisation
 * mechanism — it is presentation plumbing only.
 */

import { checkOwnerProfile } from "@/lib/auth/client-actions";

function readCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((c) => c.startsWith("nlbf_csrf="));
  return match ? decodeURIComponent(match.split("=")[1]) : null;
}

async function request(
  path: string,
  method: "POST" | "PATCH" | "DELETE" | "GET",
  body?: unknown
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const csrfToken = readCsrfCookie();
  if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: response.ok, status: response.status, data };
}

export interface OwnerBusiness {
  businessId: string;
  businessName: string;
  businessSlug: string;
  businessCategory: string;
  description: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
  timezone: string;
  status: "active" | "deleted";
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

function toBusiness(raw: unknown): OwnerBusiness {
  return raw as OwnerBusiness;
}

export async function fetchMyBusinesses(): Promise<{
  ok: boolean;
  active: OwnerBusiness[];
  deleted: OwnerBusiness[];
  error?: string;
}> {
  try {
    const result = await request("/api/owner/businesses", "GET");
    if (result.status === 401 || result.status === 403) {
      return { ok: false, active: [], deleted: [], error: result.data.error as string };
    }
    if (!result.ok) {
      return {
        ok: false,
        active: [],
        deleted: [],
        error: (result.data.error as string) ?? "Could not load your businesses.",
      };
    }
    return {
      ok: true,
      active: (result.data.active as unknown[]).map(toBusiness),
      deleted: (result.data.deleted as unknown[]).map(toBusiness),
    };
  } catch {
    return {
      ok: false,
      active: [],
      deleted: [],
      error: "Network problem. Could not load your businesses.",
    };
  }
}

export async function fetchBusiness(businessId: string): Promise<{
  ok: boolean;
  business?: OwnerBusiness;
  error?: string;
}> {
  try {
    const result = await request(`/api/owner/businesses/${encodeURIComponent(businessId)}`, "GET");
    if (!result.ok) {
      return { ok: false, error: (result.data.error as string) ?? "Could not load this business." };
    }
    return { ok: true, business: toBusiness(result.data.business) };
  } catch {
    return { ok: false, error: "Network problem. Could not load this business." };
  }
}

export interface BusinessFormValues {
  businessName: string;
  businessSlug: string;
  businessCategory: string;
  description: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  timezone: string;
}

export async function createBusiness(
  values: BusinessFormValues
): Promise<{ ok: boolean; business?: OwnerBusiness; error?: string }> {
  const result = await request("/api/owner/businesses", "POST", values);
  if (!result.ok) {
    return { ok: false, error: (result.data.error as string) ?? "Business creation failed." };
  }
  return { ok: true, business: toBusiness(result.data.business) };
}

export async function updateBusiness(
  businessId: string,
  values: Omit<BusinessFormValues, "businessSlug">
): Promise<{ ok: boolean; business?: OwnerBusiness; error?: string }> {
  const result = await request(
    `/api/owner/businesses/${encodeURIComponent(businessId)}`,
    "PATCH",
    values
  );
  if (!result.ok) {
    return { ok: false, error: (result.data.error as string) ?? "Update failed. Your changes were not saved." };
  }
  return { ok: true, business: toBusiness(result.data.business) };
}

export async function deleteBusiness(
  businessId: string
): Promise<{ ok: boolean; error?: string }> {
  const result = await request(
    `/api/owner/businesses/${encodeURIComponent(businessId)}`,
    "DELETE"
  );
  if (!result.ok) {
    return { ok: false, error: (result.data.error as string) ?? "Removal failed. Please try again." };
  }
  return { ok: true };
}

export async function checkSlugAvailability(
  slug: string
): Promise<{ available: boolean; reason?: string }> {
  try {
    const result = await request(
      `/api/owner/businesses/slug-check?slug=${encodeURIComponent(slug)}`,
      "GET"
    );
    if (!result.ok) return { available: false, reason: "Could not check availability." };
    return {
      available: result.data.available === true,
      reason: result.data.reason as string | undefined,
    };
  } catch {
    return { available: false, reason: "Could not check availability." };
  }
}

/**
 * Ensure a valid owner session before showing owner business pages.
 * Client-side convenience only; the server re-verifies everything.
 */
export async function ensureOwnerSession(): Promise<boolean> {
  const profile = await checkOwnerProfile();
  return profile.ok && profile.exists;
}
