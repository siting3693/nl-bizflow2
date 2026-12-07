"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  CalendarDays,
  Globe,
  MoreVertical,
  Plus,
  Store,
  Archive,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { PageHeading, SectionHeading, MutedText } from "@/components/ui/typography";
import { Badge } from "@/components/ui/feedback";
import { DropdownMenu } from "@/components/ui/feedback";
import { Modal, Alert } from "@/components/ui/feedback";
import { Skeleton, EmptyState } from "@/components/ui/data-display";
import {
  fetchMyBusinesses,
  deleteBusiness,
  type OwnerBusiness,
} from "@/lib/business/client-actions";
import { OwnerNav } from "@/features/owner/components/OwnerNav";

const CATEGORY_EMOJI: Record<string, string> = {
  "Auto repair & maintenance": "🔧",
  "Beauty & spa": "💆",
  "Cleaning services": "🧹",
  Consulting: "📊",
  "Education & tutoring": "📚",
  "Event services": "🎪",
  "Fitness & personal training": "🏋️",
  "Hair & grooming": "💈",
  "Home improvement & repair": "🏠",
  "IT & tech support": "💻",
  "Legal services": "⚖️",
  "Photography & video": "📷",
  "Real estate services": "🏢",
  "Tailoring & alterations": "✂️",
  Other: "🧾",
};

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function BusinessCard({
  business,
  archived,
  onRemove,
}: {
  business: OwnerBusiness;
  archived: boolean;
  onRemove: (business: OwnerBusiness) => void;
}) {
  return (
    <Card className="flex h-full flex-col transition-[box-shadow,transform] duration-[220ms] hover:shadow-[0_8px_24px_rgba(32,43,60,0.10)]">
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card bg-primary-soft text-lg"
            >
              {CATEGORY_EMOJI[business.businessCategory] ?? "🧾"}
            </span>
            <div className="min-w-0">
              <SectionHeading as="h4" className="truncate">
                {business.businessName}
              </SectionHeading>
              <MutedText size="sm" className="truncate">
                {business.businessCategory}
              </MutedText>
            </div>
          </div>
          {!archived ? (
            <DropdownMenu
              trigger={
                <span
                  aria-label={`Actions for ${business.businessName}`}
                  className="rounded-button p-1.5 text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
                >
                  <MoreVertical aria-hidden="true" className="h-5 w-5" />
                </span>
              }
              items={[
                { label: "Edit business information", onSelect: () => (window.location.href = `/owner/businesses/${business.businessId}/edit`) },
                { label: "Remove business", onSelect: () => onRemove(business), destructive: true },
              ]}
            />
          ) : (
            <Badge variant="pending">
              <Archive aria-hidden="true" className="h-3 w-3" />
              Archived
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={archived ? "pending" : "success"}>
            {archived ? "Inactive" : "Active"}
          </Badge>
        </div>

        <dl className="grid gap-1.5 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <Globe aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <dt className="sr-only">Web address</dt>
            <dd className="truncate font-mono text-[0.8125rem]">/b/{business.businessSlug}</dd>
          </div>
          <div className="flex items-center gap-2">
            <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <dt className="sr-only">Created</dt>
            <dd>Created {formatDate(business.createdAt)}</dd>
          </div>
        </dl>

        <div className="mt-auto pt-1">
          {archived ? (
            <Link href={`/owner/businesses/${business.businessId}/archived`}>
              <Button variant="outline" size="sm">
                View archived information
              </Button>
            </Link>
          ) : (
            <Link href={`/owner/businesses/${business.businessId}`}>
              <Button size="sm">
                <Store aria-hidden="true" className="h-4 w-4" />
                Manage
              </Button>
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Business list (Phase 5). Shows active businesses as cards, archived
 * (soft-deleted) businesses in a clearly separated section, with loading
 * skeleton, empty state and error state. No fake metrics are displayed.
 */
export function BusinessListClient({ email }: { email: string }) {
  const [state, setState] = useState<
    { status: "loading" } | { status: "error"; message: string } | { status: "ready"; active: OwnerBusiness[]; deleted: OwnerBusiness[] }
  >({ status: "loading" });
  const [removeTarget, setRemoveTarget] = useState<OwnerBusiness | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [removedNotice, setRemovedNotice] = useState(false);

  function load() {
    setState({ status: "loading" });
    fetchMyBusinesses().then((result) => {
      if (result.ok) {
        setState({ status: "ready", active: result.active, deleted: result.deleted });
      } else {
        setState({ status: "error", message: result.error ?? "Could not load your businesses." });
      }
    });
  }

  useEffect(load, []);

  async function handleConfirmRemove() {
    if (!removeTarget) return;
    setRemoving(true);
    setRemoveError(null);
    const result = await deleteBusiness(removeTarget.businessId);
    setRemoving(false);
    if (result.ok) {
      setRemoveTarget(null);
      setRemovedNotice(true);
      load();
    } else {
      setRemoveError(result.error ?? "Removal failed. Please try again.");
    }
  }

  return (
    <main className="min-h-screen bg-warm-white">
      <OwnerNav email={email} />

      <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <Stack gap={6}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <PageHeading as="h2">My Businesses</PageHeading>
              <MutedText>
                Create, manage and switch between your businesses. Each business has its own independent profile and web address.
              </MutedText>
            </div>
            {state.status === "ready" ? (
              <Link href="/owner/businesses/new">
                <Button>
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  Add Business
                </Button>
              </Link>
            ) : null}
          </div>

          {removedNotice ? (
            <Alert variant="success" title="Business removed">
              It is now inactive and archived below; its historical records are preserved.
            </Alert>
          ) : null}

          {state.status === "loading" ? (
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Card key={i}>
                  <CardContent className="flex flex-col gap-4">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-10 w-10 rounded-card" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-3/4" />
                        <Skeleton className="h-3 w-1/2" />
                      </div>
                    </div>
                    <Skeleton className="h-3 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                    <Skeleton className="h-9 w-28 rounded-button" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : null}

          {state.status === "error" ? (
            <EmptyState
              title="Could not load your businesses"
              description={state.message}
              action={
                <Button variant="outline" onClick={load}>
                  Try again
                </Button>
              }
            />
          ) : null}

          {state.status === "ready" ? (
            <>
              {state.active.length === 0 && state.deleted.length === 0 ? (
                <EmptyState
                  icon={<Building2 className="h-8 w-8" />}
                  title="No businesses yet"
                  description="Create your first business to start building its profile, services and website."
                  action={
                    <Link href="/owner/businesses/new">
                      <Button size="lg">
                        <Plus aria-hidden="true" className="h-4 w-4" />
                        Create Your First Business
                      </Button>
                    </Link>
                  }
                />
              ) : null}

              {state.active.length > 0 ? (
                <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                  {state.active.map((business) => (
                    <BusinessCard
                      key={business.businessId}
                      business={business}
                      archived={false}
                      onRemove={setRemoveTarget}
                    />
                  ))}
                </div>
              ) : null}

              {state.deleted.length > 0 ? (
                <section aria-label="Archived businesses" className="mt-4">
                  <SectionHeading as="h3">
                    Archived businesses
                  </SectionHeading>
                  <MutedText size="sm" className="mb-4">
                    Removed businesses are inactive and read-only. Their records are preserved for history.
                  </MutedText>
                  <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {state.deleted.map((business) => (
                      <BusinessCard
                        key={business.businessId}
                        business={business}
                        archived={true}
                        onRemove={setRemoveTarget}
                      />
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          ) : null}
        </Stack>
      </div>

      <Modal
        open={removeTarget !== null}
        onClose={() => {
          if (!removing) {
            setRemoveTarget(null);
            setRemoveError(null);
          }
        }}
        title="Remove this business?"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setRemoveTarget(null);
                setRemoveError(null);
              }}
              disabled={removing}
            >
              Cancel
            </Button>
            <Button variant="destructive" loading={removing} onClick={handleConfirmRemove}>
              Remove Business
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p>
            <strong>{removeTarget?.businessName}</strong> will become inactive.
          </p>
          <ul className="list-disc pl-5 text-sm">
            <li>The business will no longer be active or manageable.</li>
            <li>Its public website will eventually become unavailable.</li>
            <li>It cannot receive new customer activity.</li>
            <li>Historical records will be preserved — nothing is permanently deleted.</li>
          </ul>
          {removeError ? <Alert variant="error" title="Removal failed">{removeError}</Alert> : null}
        </div>
      </Modal>

      {/* Kept for accessibility parity: focus returns through the dialog. */}
    </main>
  );
}
