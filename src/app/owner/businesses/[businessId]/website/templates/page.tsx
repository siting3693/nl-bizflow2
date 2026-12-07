import Link from "next/link";
import { requireOwnerPage } from "@/server/guards";
import { getWebsiteConfiguration } from "@/server/website";
import { WebsiteGalleryClient } from "@/features/website/components/WebsiteGalleryClient";
import { OwnerNav } from "@/features/owner/components/OwnerNav";
import { Button } from "@/components/ui/button";
import { PageContainer, Card, CardContent, Stack } from "@/components/ui/layout";
import { PageHeading } from "@/components/ui/typography";
import { EmptyState } from "@/components/ui/data-display";

/**
 * /owner/businesses/[businessId]/website/templates — template gallery (Phase 6).
 */
export default async function WebsiteTemplatesPage({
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

  const config = await getWebsiteConfiguration(ownerUid, businessId);

  return (
    <WebsiteGalleryClient
      email={email}
      businessId={businessId}
      businessName={business.businessName}
      currentTemplateId={config?.templateId ?? null}
      hasConfig={config !== null}
    />
  );
}
