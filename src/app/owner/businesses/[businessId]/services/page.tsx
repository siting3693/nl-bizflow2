import Link from "next/link";
import { requireOwnerPage } from "@/server/guards";
import { getOwnerBusiness } from "@/server/business";
import { listServices } from "@/server/services";
import { OwnerNav } from "@/features/owner/components/OwnerNav";
import { ServicesManagerClient } from "@/features/services/components/ServicesManagerClient";
import { Button } from "@/components/ui/button";
import { PageContainer, Card, CardContent, Stack } from "@/components/ui/layout";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { EmptyState } from "@/components/ui/data-display";

/**
 * /owner/businesses/[businessId]/services — dedicated service management
 * (Phase 8). Independent from the website builder: services, their status
 * and their request forms are managed here; the builder and public website
 * render ACTIVE services only at publish time.
 */
export default async function ServicesPage({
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
    business = await getOwnerBusiness(ownerUid, businessId);
  } catch {
    business = null;
  }
  let services: Awaited<ReturnType<typeof listServices>> = [];
  if (business) {
    services = await listServices(ownerUid, businessId);
  }

  if (!business) {
    return (
      <main className="min-h-screen bg-warm-white">
        <OwnerNav email={email} />
        <PageContainer width="wide" className="py-10">
          <Stack gap={6}>
            <PageHeading as="h2">Business not found</PageHeading>
            <Card>
              <CardContent>
                <EmptyState
                  title="You do not have access to this business"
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
      <OwnerNav email={email} selectedBusinessId={businessId} />
      <PageContainer width="wide" className="py-10">
        <Stack gap={6}>
          <div>
            <PageHeading as="h2">Services — {business.businessName}</PageHeading>
            <MutedText>
              Create the services you offer and build a request form for each. Active
              services appear on your public website the next time you publish it.
            </MutedText>
          </div>
          <ServicesManagerClient
            businessId={businessId}
            businessName={business.businessName}
            initialServices={JSON.parse(JSON.stringify(services))}
          />
        </Stack>
      </PageContainer>
    </main>
  );
}
