import Link from "next/link";
import { requireOwnerPage } from "@/server/guards";
import { getOwnerBusiness } from "@/server/business";
import { getService } from "@/server/services";
import { getServicePricing } from "@/server/pricing";
import { PricingManagerClient } from "@/features/services/components/PricingManagerClient";
import { Button } from "@/components/ui/button";
import { PageContainer, Card, CardContent, Stack } from "@/components/ui/layout";
import { PageHeading } from "@/components/ui/typography";
import { EmptyState } from "@/components/ui/data-display";

/**
 * /owner/businesses/[businessId]/services/[serviceId]/pricing — Phase 9
 * pricing management. Membership and service-in-business ownership are
 * verified server-side before anything renders.
 */
export default async function ServicePricingPage({
  params,
}: {
  params: Promise<{ businessId: string; serviceId: string }>;
}) {
  const { ownerUid } = await requireOwnerPage();
  const { businessId, serviceId } = await params;

  let business = null;
  try {
    business = await getOwnerBusiness(ownerUid, businessId);
  } catch {
    business = null;
  }

  let service = null;
  if (business) {
    try {
      service = await getService(ownerUid, businessId, serviceId);
    } catch {
      service = null;
    }
  }

  if (!business || !service) {
    return (
      <main className="min-h-screen bg-warm-white">
        <PageContainer width="wide" className="py-10">
          <Stack gap={6}>
            <PageHeading as="h2">Service not found</PageHeading>
            <Card>
              <CardContent>
                <EmptyState
                  title="You do not have access to this service"
                  action={
                    <Link href={`/owner/businesses/${businessId}/services`}>
                      <Button variant="outline">Back to services</Button>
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

  const pricing = await getServicePricing(ownerUid, businessId, serviceId);

  return (
    <PricingManagerClient
      businessId={businessId}
      service={JSON.parse(JSON.stringify(service))}
      initialPricing={JSON.parse(JSON.stringify(pricing))}
    />
  );
}
