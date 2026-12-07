"use client";

/**
 * Client-side pricing actions (Phase 9). Presentation plumbing only — the
 * server re-verifies membership and validates every rule; price totals are
 * always computed server-side, never trusted from the client.
 */

import type { PricingConfig } from "@/types/pricing";
import type { CalculationResult } from "@/lib/pricing/calculate";

function readCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((c) => c.startsWith("nlbf_csrf="));
  return match ? decodeURIComponent(match.split("=")[1]) : null;
}

async function postAction(
  businessId: string,
  body: Record<string, unknown>
): Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string }> {
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const csrfToken = readCsrfCookie();
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
    const response = await fetch(`/api/owner/businesses/${encodeURIComponent(businessId)}/services`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      return { ok: false, error: (data.error as string) ?? "The action failed. Please try again.", data };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: "Network problem. Please try again." };
  }
}

export interface ServicePricingView {
  config: PricingConfig | null;
  pricingVersionId: string | null;
  versionNumber: number | null;
  versionCount: number;
}

export async function fetchServicePricing(
  businessId: string,
  serviceId: string
): Promise<{ ok: boolean; pricing?: ServicePricingView; error?: string }> {
  try {
    const response = await fetch(
      `/api/owner/businesses/${encodeURIComponent(businessId)}/services/${encodeURIComponent(serviceId)}/pricing`
    );
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      return { ok: false, error: (data.error as string) ?? "Could not load pricing." };
    }
    return { ok: true, pricing: data.pricing as ServicePricingView };
  } catch {
    return { ok: false, error: "Network problem. Could not load pricing." };
  }
}

export async function savePricing(
  businessId: string,
  serviceId: string,
  config: PricingConfig
): Promise<{ ok: boolean; versionNumber?: number; config?: PricingConfig; error?: string }> {
  const result = await postAction(businessId, { action: "save-pricing", serviceId, config });
  if (!result.ok) return { ok: false, error: result.error };
  return {
    ok: true,
    versionNumber: result.data?.versionNumber as number | undefined,
    config: result.data?.config as PricingConfig | undefined,
  };
}

export type PricingAnswers = Record<string, string | number | string[] | undefined>;

export async function previewPrice(
  businessId: string,
  serviceId: string,
  answers: PricingAnswers,
  quantity?: number
): Promise<{ ok: boolean; calculation?: CalculationResult; error?: string }> {
  const result = await postAction(businessId, { action: "preview-price", serviceId, answers, quantity });
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, calculation: result.data?.calculation as CalculationResult };
}

/* ── CSV import (Phase 9) ────────────────────────────────────────── */

export interface CsvPreviewSummary {
  totalRows: number;
  baseRules: number;
  charges: number;
  quantityTiers: number;
  currency: string;
}

export interface CsvPreviewResult {
  summary: CsvPreviewSummary;
  config: PricingConfig;
}

/** Parse + validate the CSV server-side; ZERO database writes. */
export async function previewCsv(
  businessId: string,
  serviceId: string,
  csv: string
): Promise<{ ok: boolean; preview?: CsvPreviewResult; error?: string; details?: { row: number; column: string; message: string }[] }> {
  const result = await postAction(businessId, { action: "preview-csv", serviceId, csv });
  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
      details: result.data?.details as { row: number; column: string; message: string }[] | undefined,
    };
  }
  return { ok: true, preview: result.data?.preview as CsvPreviewResult };
}

/** Import the CSV after owner confirmation: atomic new pricing version. */
export async function importCsv(
  businessId: string,
  serviceId: string,
  csv: string
): Promise<{ ok: boolean; versionNumber?: number; summary?: CsvPreviewSummary; error?: string; details?: { row: number; column: string; message: string }[] }> {
  const result = await postAction(businessId, { action: "import-csv", serviceId, csv });
  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
      details: result.data?.details as { row: number; column: string; message: string }[] | undefined,
    };
  }
  const imported = result.data?.imported as (CsvPreviewSummary & { versionId: string; versionNumber: number }) | undefined;
  return { ok: true, versionNumber: imported?.versionNumber, summary: imported };
}
