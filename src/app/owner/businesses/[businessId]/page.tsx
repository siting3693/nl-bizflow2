import Link from "next/link";
import { requireOwnerPage } from "@/server/guards";
import { getOwnerBusiness } from "@/server/business";
import { BusinessManageClient } from "@/features/owner/components/BusinessManageClient";
import { OwnerNav } from "@/features/owner/components/OwnerNav";
import { Button } from "@/components/ui/button";
import { PageContainer, Card, CardContent, Stack } from "@/components/ui/layout";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { EmptyState } from "@/components/ui/data-display";

/**
 * /owner/businesses/[businessId] — business management shell. Membership is
 * verified server-side; an inaccessible or deleted business gets a safe
 * error state with a route back to the business list.
 */
export default async function BusinessManagePage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const { ownerUid } = await requireOwnerPage();
  const { businessId } = await params;
  const { created } = await searchParams;
  const { findOwnerProfile } = await import("@/server/guards");
  const profile = await findOwnerProfile(ownerUid);
  const email = profile?.email ?? "owner account";

  const { getWebsiteConfiguration } = await import("@/server/website");
  let hasWebsite = false;
  try {
    hasWebsite = (await getWebsiteConfiguration(ownerUid, businessId)) !== null;
  } catch {
    hasWebsite = false;
  }

  let business = null;
  let failure: "not-found" | "deleted" | null = null;
  try {
    business = await getOwnerBusiness(ownerUid, businessId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    failure = message.includes("no longer active") ? "deleted" : "not-found";
  }

  if (!business) {
    return (
      <main className="min-h-screen bg-warm-white">
        <OwnerNav email={email} />
        <PageContainer width="wide" className="py-10">
          <Stack gap={6}>
            <PageHeading as="h2">
              {failure === "deleted" ? "This business is no longer active" : "Business not found"}
            </PageHeading>
            <Card>
              <CardContent>
                <EmptyState
                  title={
                    failure === "deleted"
                      ? "This business was removed"
                      : "You do not have access to this business"
                  }
                  description={
                    failure === "deleted"
                      ? "The business has been removed and is archived. View it from your business list."
                      : "The business does not exist or your account is not its owner."
                  }
                  action={
                    <Link href="/owner/businesses">
                      <Button variant="outline">Back to my businesses</Button>
                    </Link>
                  }
                />
              </CardContent>
            </Card>
            <MutedText size="sm">
              If you believe this is an error, sign out and back in, then try again.
            </MutedText>
          </Stack>
        </PageContainer>
      </main>
    );
  }

  return (
    <BusinessManageClient
      email={email}
      business={business}
      justCreated={created === "1"}
      hasWebsite={hasWebsite}
    />
  );
}
