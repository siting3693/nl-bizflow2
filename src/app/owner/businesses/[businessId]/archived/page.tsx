import Link from "next/link";
import { Archive } from "lucide-react";
import { requireOwnerPage } from "@/server/guards";
import { getArchivedBusiness } from "@/server/business";
import { OwnerNav } from "@/features/owner/components/OwnerNav";
import { Button } from "@/components/ui/button";
import { PageContainer, Card, CardContent, Stack } from "@/components/ui/layout";
import { PageHeading, SectionHeading, MutedText } from "@/components/ui/typography";
import { Badge, Alert } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/data-display";

/**
 * /owner/businesses/[businessId]/archived — read-only archived view of a
 * soft-deleted business. No management actions are available here.
 */
export default async function ArchivedBusinessPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { ownerUid } = await requireOwnerPage();
  const { businessId } = await params;
  const { findOwnerProfile } = await import("@/server/guards");
  const profile = await findOwnerProfile(ownerUid);
  const email = profile?.email ?? "owner account";

  let business = null;
  try {
    business = await getArchivedBusiness(ownerUid, businessId);
  } catch {
    business = null;
  }

  if (!business) {
    return (
      <main className="min-h-screen bg-warm-white">
        <OwnerNav email={email} />
        <PageContainer width="wide" className="py-10">
          <Stack gap={6}>
            <PageHeading as="h2">Archived business not found</PageHeading>
            <Card>
              <CardContent>
                <EmptyState
                  title="Nothing to show"
                  description="This archived business does not exist or your account is not its owner."
                  action={
                    <Link href="/owner/businesses">
                      <Button variant="outline">Back to my businesses</Button>
                    </Link>
                  }
                />
              </CardContent>
            </Card>
          </Stack>
        </PageContainer>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-warm-white">
      <OwnerNav email={email} />
      <PageContainer width="wide" className="py-10">
        <Stack gap={6}>
          <div className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 items-center justify-center rounded-card bg-surface-muted"
            >
              <Archive className="h-6 w-6 text-muted-foreground" />
            </span>
            <div>
              <PageHeading as="h2">{business.businessName}</PageHeading>
              <div className="mt-1 flex items-center gap-2">
                <Badge variant="pending">Archived — inactive</Badge>
                <MutedText size="sm">{business.businessCategory}</MutedText>
              </div>
            </div>
          </div>

          <Alert variant="warning" title="This business has been removed">
            It is inactive and read-only. Historical records are preserved. The web address
            /b/{business.businessSlug} remains reserved and will not be reused.
          </Alert>

          <Card>
            <CardContent>
              <SectionHeading as="h4" className="mb-4">
                Archived business information
              </SectionHeading>
              <dl className="grid gap-3 text-[0.9375rem]">
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">Web address</dt>
                  <dd className="font-mono">/b/{business.businessSlug}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">Timezone</dt>
                  <dd>{business.timezone}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">Contact email</dt>
                  <dd>{business.contactEmail ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">Contact phone</dt>
                  <dd>{business.contactPhone ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">Address</dt>
                  <dd>{business.address ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">Created</dt>
                  <dd>
                    {new Date(business.createdAt).toLocaleDateString(undefined, {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">Removed</dt>
                  <dd>
                    {business.deletedAt
                      ? new Date(business.deletedAt).toLocaleDateString(undefined, {
                          year: "numeric",
                          month: "long",
                          day: "numeric",
                        })
                      : "—"}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </Stack>
      </PageContainer>
    </main>
  );
}
