import Link from "next/link";
import { LayoutTemplate } from "lucide-react";
import { requireOwnerPage } from "@/server/guards";
import { getWebsiteConfiguration } from "@/server/website";
import { WebsiteBuilderClient } from "@/features/website/components/WebsiteBuilderClient";
import { OwnerNav } from "@/features/owner/components/OwnerNav";
import { Button } from "@/components/ui/button";
import { PageContainer, Card, CardContent, Stack } from "@/components/ui/layout";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { EmptyState } from "@/components/ui/data-display";

/**
 * /owner/businesses/[businessId]/website — website builder (Phase 6).
 * Membership verified server-side; loads THIS business's configuration.
 */
export default async function WebsiteBuilderPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { ownerUid } = await requireOwnerPage();
  const { businessId } = await params;
  const { findOwnerProfile } = await import("@/server/guards");
  const profile = await findOwnerProfile(ownerUid);
  const email = profile?.email ?? "owner account";

  const { getOwnerBusiness } = await import("@/server/business");
  let business = null;
  try {
    business = await getOwnerBusiness(ownerUid, businessId);
  } catch {
    business = null;
  }
  const config = await getWebsiteConfiguration(ownerUid, businessId);

  // Active services for the live preview (Phase 8). Reading failures never
  // block the builder — the preview simply falls back to placeholders.
  let activeServices: {
    serviceId: string;
    name: string;
    description: string;
    hasRequestForm: boolean;
  }[] = [];
  try {
    const { listServices } = await import("@/server/services");
    const allServices = await listServices(ownerUid, businessId);
    activeServices = allServices
      .filter((s) => s.status === "active")
      .map((s) => ({
        serviceId: s.serviceId,
        name: s.name,
        description: s.description,
        hasRequestForm: s.formVersionId !== null,
      }));
  } catch {
    activeServices = [];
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

  if (!config || !config.templateId) {
    return (
      <main className="min-h-screen bg-warm-white">
        <OwnerNav email={email} selectedBusinessId={businessId} />
        <PageContainer width="wide" className="py-10">
          <Stack gap={6}>
            <div>
              <PageHeading as="h2">Website for {business.businessName}</PageHeading>
              <MutedText>No template selected yet.</MutedText>
            </div>
            <Card>
              <CardContent>
                <EmptyState
                  icon={<LayoutTemplate className="h-8 w-8" />}
                  title="Choose a template to start building"
                  description="Pick one of three professionally designed templates, then customise it with your own content."
                  action={
                    <Link href={`/owner/businesses/${businessId}/website/templates`}>
                      <Button>Browse templates</Button>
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
    <WebsiteBuilderClient
      email={email}
      businessId={businessId}
      businessName={business.businessName}
      businessSlug={business.businessSlug}
      initialConfig={config}
      initialServices={activeServices}
    />
  );
}
