"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, ChevronsUpDown, Loader2 } from "lucide-react";
import { DropdownMenu } from "@/components/ui/feedback";
import { fetchMyBusinesses, type OwnerBusiness } from "@/lib/business/client-actions";

/**
 * Business switcher for the owner navigation. The dropdown content is loaded
 * from the server via the owner API; selection navigates to the business
 * management context. This is a navigation aid only — never an authorisation
 * mechanism (the server re-verifies membership on every business page).
 */
export function BusinessSwitcher({
  selectedBusinessId,
  variant = "nav",
}: {
  selectedBusinessId?: string | null;
  variant?: "nav" | "page";
}) {
  const router = useRouter();
  const [businesses, setBusinesses] = useState<OwnerBusiness[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchMyBusinesses().then((result) => {
      if (cancelled) return;
      if (result.ok) setBusinesses(result.active);
      else setLoadFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = businesses?.find((b) => b.businessId === selectedBusinessId) ?? null;

  const items = [
    ...(businesses ?? [])
      .filter((b) => b.businessId !== selectedBusinessId)
      .map((b) => ({
        label: b.businessName,
        onSelect: () =>
          router.push(`/owner/businesses/${encodeURIComponent(b.businessId)}`),
      })),
    {
      label: "All businesses",
      onSelect: () => router.push("/owner/businesses"),
    },
  ];

  return (
    <DropdownMenu
      trigger={
        <button
          type="button"
          className={`inline-flex max-w-[16rem] items-center gap-2 rounded-button border border-border bg-surface px-3 text-[0.9375rem] font-medium text-foreground transition-colors duration-[180ms] hover:bg-surface-muted ${
            variant === "nav" ? "h-9 text-sm" : "h-11"
          }`}
        >
          {loadFailed ? (
            <span className="truncate text-muted-foreground">Businesses unavailable</span>
          ) : businesses === null ? (
            <>
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-muted-foreground" />
              <span className="truncate text-muted-foreground">Loading…</span>
            </>
          ) : selected ? (
            <>
              <Building2 aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
              <span className="truncate">{selected.businessName}</span>
            </>
          ) : (
            <>
              <Building2 aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{businesses && businesses.length === 0 ? "No business yet" : "Select business"}</span>
            </>
          )}
          <ChevronsUpDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      }
      items={
        businesses !== null && businesses.length === 0
          ? [
              {
                label: "No businesses yet — create one",
                onSelect: () => router.push("/owner/businesses/new"),
              },
            ]
          : items
      }
    />
  );
}
