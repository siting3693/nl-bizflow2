"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Clock,
  Globe,
  LayoutTemplate,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Store,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, Card, CardContent, Stack, Grid } from "@/components/ui/layout";
import { PageHeading, SectionHeading, MutedText } from "@/components/ui/typography";
import { Badge, Modal, Alert } from "@/components/ui/feedback";
import {
  deleteBusiness,
  type OwnerBusiness,
} from "@/lib/business/client-actions";
import { OwnerNav } from "@/features/owner/components/OwnerNav";

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/**
 * Business management shell (Phase 5): business overview, edit action and
 * soft-deletion with explicit confirmation. Foundational page — service and
 * website modules arrive in later phases.
 */
export function BusinessManageClient({
  email,
  business,
  justCreated,
  hasWebsite,
}: {
  email: string;
  business: OwnerBusiness;
  justCreated?: boolean;
  hasWebsite?: boolean;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  async function handleRemove() {
    setRemoving(true);
    setRemoveError(null);
    const result = await deleteBusiness(business.businessId);
    setRemoving(false);
    if (result.ok) {
      router.push("/owner/businesses");
      router.refresh();
    } else {
      setRemoveError(result.error ?? "Removal failed. Please try again.");
    }
  }

  return (
    <main className="min-h-screen bg-warm-white">
      <OwnerNav email={email} selectedBusinessId={business.businessId} />
      <PageContainer width="wide" className="py-10">
        <Stack gap={6}>
          {justCreated ? (
            <Alert variant="success" title="Business created successfully">
              Your business profile is ready. Services, the website builder and other modules
              arrive in upcoming phases.
            </Alert>
          ) : null}

          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-center gap-4">
              <span
                aria-hidden="true"
                className="flex h-12 w-12 items-center justify-center rounded-card bg-primary-soft"
              >
                <Store className="h-6 w-6 text-navy" />
              </span>
              <div>
                <PageHeading as="h2">{business.businessName}</PageHeading>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge variant={business.status === "active" ? "success" : "pending"}>
                    {business.status === "active" ? "Active" : "Inactive"}
                  </Badge>
                  <MutedText size="sm">{business.businessCategory}</MutedText>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href={`/owner/businesses/${business.businessId}/edit`}>
                <Button variant="outline">
                  <Pencil aria-hidden="true" className="h-4 w-4" />
                  Edit information
                </Button>
              </Link>
              <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
                <Trash2 aria-hidden="true" className="h-4 w-4" />
                Remove business
              </Button>
            </div>
          </div>

          <Card>
            <CardContent>
              <SectionHeading as="h4" className="mb-4">
                Business profile
              </SectionHeading>
              <Grid cols={2} className="gap-x-8 gap-y-4">
                <ProfileItem icon={<Globe className="h-4 w-4" />} label="Web address">
                  <span className="font-mono">/b/{business.businessSlug}</span>
                  <span className="text-muted-foreground"> (public page arrives in a later phase)</span>
                </ProfileItem>
                <ProfileItem icon={<Clock className="h-4 w-4" />} label="Timezone">
                  {business.timezone}
                </ProfileItem>
                <ProfileItem icon={<Mail className="h-4 w-4" />} label="Contact email">
                  {business.contactEmail ?? "—"}
                </ProfileItem>
                <ProfileItem icon={<Phone className="h-4 w-4" />} label="Contact phone">
                  {business.contactPhone ?? "—"}
                </ProfileItem>
                <ProfileItem icon={<MapPin className="h-4 w-4" />} label="Address">
                  {business.address ?? "—"}
                </ProfileItem>
                <ProfileItem icon={<CalendarDays className="h-4 w-4" />} label="Created">
                  {formatDate(business.createdAt)}
                </ProfileItem>
              </Grid>
              {business.description ? (
                <div className="mt-6 border-t border-border pt-4">
                  <MutedText size="sm" className="mb-1 font-medium">
                    Description
                  </MutedText>
                  <p className="text-[0.9375rem] text-foreground/85">{business.description}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <SectionHeading as="h4">Website</SectionHeading>
                  <MutedText size="sm">
                    Choose a template, customise content and preview your business website. Publishing goes live in Phase 7.
                  </MutedText>
                </div>
                <Link href={`/owner/businesses/${business.businessId}/website`}>
                  <Button variant={hasWebsite ? "primary" : "outline"}>
                    <LayoutTemplate aria-hidden="true" className="h-4 w-4" />
                    {hasWebsite ? "Open website builder" : "Set up website"}
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <div className="flex items-start gap-3">
                <TriangleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                <div>
                  <SectionHeading as="h4">Modules in upcoming phases</SectionHeading>
                  <MutedText size="sm">
                    Service management, the website builder, customer requests, appointments,
                    invoices and reviews will appear here once those phases are implemented.
                  </MutedText>
                </div>
              </div>
            </CardContent>
          </Card>
        </Stack>
      </PageContainer>

      <Modal
        open={confirmOpen}
        onClose={() => {
          if (!removing) setConfirmOpen(false);
        }}
        title="Remove this business?"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={removing}>
              Cancel
            </Button>
            <Button variant="destructive" loading={removing} onClick={handleRemove}>
              Remove Business
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p>
            <strong>{business.businessName}</strong> will become inactive.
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
    </main>
  );
}

function ProfileItem({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="mt-0.5 text-muted-foreground">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <p className="break-words text-[0.9375rem] text-foreground">{children}</p>
      </div>
    </div>
  );
}
