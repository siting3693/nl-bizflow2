import Link from "next/link";
import { requireOwnerPage } from "@/server/guards";
import { getOwnerBusiness } from "@/server/business";
import { BusinessFormClient } from "@/features/owner/components/BusinessFormClient";
import { OwnerNav } from "@/features/owner/components/OwnerNav";
import { Button } from "@/components/ui/button";
import { PageContainer, Card, CardContent, Stack } from "@/components/ui/layout";
import { PageHeading } from "@/components/ui/typography";
import { EmptyState } from "@/components/ui/data-display";

/**
 * /owner/businesses/[businessId]/edit — edit business information.
 * Membership verified server-side; slug is displayed but immutable.
 */
export default async function EditBusinessPage({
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
                  description="The business does not exist or your account is not its owner."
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
    <BusinessFormClient
      email={email}
      mode="edit"
      business={{
        businessId: business.businessId,
        businessName: business.businessName,
        businessSlug: business.businessSlug,
        businessCategory: business.businessCategory,
        description: business.description,
        contactEmail: business.contactEmail,
        contactPhone: business.contactPhone,
        address: business.address,
        timezone: business.timezone,
      }}
    />
  );
}
