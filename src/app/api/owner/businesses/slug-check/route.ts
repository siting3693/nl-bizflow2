import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonOk } from "@/server/auth-errors";
import { mapBusinessError } from "@/server/business-api";
import { requireOwner } from "@/server/guards";
import { checkSlugAvailability } from "@/server/business";

/**
 * GET /api/owner/businesses/slug-check?slug=...
 * Live availability hint for the creation form. Advisory only — the final
 * uniqueness decision happens atomically in the creation transaction.
 */
export async function GET(request: NextRequest) {
  try {
    const { ownerUid } = await requireOwner();
    const parsed = z
      .object({ slug: z.string().trim().max(48) })
      .safeParse({ slug: request.nextUrl.searchParams.get("slug") ?? "" });
    if (!parsed.success) {
      return jsonOk({ available: false, reason: "Enter a web address." });
    }
    const result = await checkSlugAvailability(ownerUid, parsed.data.slug);
    return jsonOk(result);
  } catch (error) {
    return mapBusinessError(error, "slug-check");
  }
}
