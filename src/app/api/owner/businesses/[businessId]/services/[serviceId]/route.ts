import { NextRequest } from "next/server";
import { jsonOk, jsonError } from "@/server/auth-errors";
import { mapBusinessError } from "@/server/business-api";
import { requireOwner } from "@/server/guards";
import {
  getService,
  getFormVersion,
  ServiceError,
} from "@/server/services";

/**
 * Single-service API (Phase 8), scoped to one business:
 *   GET                         → service details
 *   GET ?version={versionId}    → a historical form definition
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ businessId: string; serviceId: string }> }
) {
  try {
    const { ownerUid } = await requireOwner();
    const { businessId, serviceId } = await params;

    const versionId = _request.nextUrl.searchParams.get("version");
    if (versionId) {
      const version = await getFormVersion(ownerUid, businessId, serviceId, versionId);
      return jsonOk({ version });
    }
    const service = await getService(ownerUid, businessId, serviceId);
    return jsonOk({ service });
  } catch (error) {
    if (error instanceof ServiceError) {
      return jsonError(error.message, error.status);
    }
    return mapBusinessError(error, "service-get");
  }
}
