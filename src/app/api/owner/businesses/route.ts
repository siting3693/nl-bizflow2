import { NextRequest } from "next/server";
import { jsonOk } from "@/server/auth-errors";
import { businessFormSchema, withOwnerBusinessApi } from "@/server/business-api";
import { createBusiness, listOwnerBusinesses } from "@/server/business";
import { withOwnerBusinessApiNoBody } from "@/server/business-api";

/**
 * POST /api/owner/businesses — create a business.
 * Atomic server-side operation: validates input, reserves the slug inside a
 * Firestore transaction and creates the trusted owner membership. Returns
 * 409 when the slug is taken (case-insensitive).
 */
export async function POST(request: NextRequest) {
  return withOwnerBusinessApi(request, businessFormSchema, async ({ ownerUid, body }) => {
    const business = await createBusiness({
      ownerUid,
      businessName: body.businessName,
      businessSlug: body.businessSlug,
      businessCategory: body.businessCategory,
      description: body.description ?? null,
      contactEmail: body.contactEmail ?? null,
      contactPhone: body.contactPhone ?? null,
      address: body.address ?? null,
      timezone: body.timezone,
    });
    return jsonOk({ business });
  });
}

/**
 * GET /api/owner/businesses
 * Returns all businesses (active + archived) for the session-authenticated
 * owner. Ownership is derived from the verified session, never the client.
 */
export async function GET(_request: NextRequest) {
  return withOwnerBusinessApiNoBody(_request, async ({ ownerUid }) => {
    const businesses = await listOwnerBusinesses(ownerUid);
    return jsonOk({ ...businesses });
  });
}
