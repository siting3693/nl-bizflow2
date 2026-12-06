import { NextRequest } from "next/server";
import { jsonOk } from "@/server/auth-errors";
import { withOwnerBusinessApiNoBody } from "@/server/business-api";
import { softDeleteBusiness } from "@/server/business";

/**
 * DELETE /api/owner/businesses/[businessId] — soft deletion only.
 * Sets status/deletedAt/deletedBy; the document, memberships and every
 * historical association are preserved. No permanent deletion exists.
 */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  const { businessId } = await params;
  return withOwnerBusinessApiNoBody(_request, async ({ ownerUid }) => {
    await softDeleteBusiness(ownerUid, businessId);
    return jsonOk({ deleted: true });
  });
}
