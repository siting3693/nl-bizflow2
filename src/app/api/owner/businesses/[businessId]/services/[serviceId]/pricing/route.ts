import { NextRequest } from "next/server";
import { jsonOk, jsonError } from "@/server/auth-errors";
import { mapBusinessError } from "@/server/business-api";
import { requireOwner } from "@/server/guards";
import { getServicePricing, PricingError } from "@/server/pricing";

/**
 * GET /api/owner/businesses/[businessId]/services/[serviceId]/pricing —
 * the service's ACTIVE pricing configuration and version metadata (Phase 9).
 * Read-only; writes go through the services action endpoint.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ businessId: string; serviceId: string }> }
) {
  try {
    const { ownerUid } = await requireOwner();
    const { businessId, serviceId } = await params;
    const pricing = await getServicePricing(ownerUid, businessId, serviceId);
    return jsonOk({ pricing });
  } catch (error) {
    if (error instanceof PricingError) {
      return jsonError(error.message, error.status);
    }
    return mapBusinessError(error, "pricing-get");
  }
}
