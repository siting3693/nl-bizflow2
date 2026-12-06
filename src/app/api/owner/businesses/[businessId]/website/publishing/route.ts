import { NextRequest } from "next/server";
import { jsonOk, jsonError } from "@/server/auth-errors";
import { mapBusinessError } from "@/server/business-api";
import { requireOwner } from "@/server/guards";
import { validateCsrf } from "@/server/csrf";
import { getPublishingStatus, publishWebsite, unpublishWebsite, PublishError } from "@/server/publishing";

/**
 * Website publishing API (Phase 7), scoped to one business:
 *   GET  → publishing status (draft + metadata)
 *   POST { action: "publish" | "unpublish" }
 *
 * Publishing always snapshots the SERVER-side stored draft — the client
 * cannot submit a snapshot that bypasses the server's saved state.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  try {
    const { ownerUid } = await requireOwner();
    const { businessId } = await params;
    const status = await getPublishingStatus(ownerUid, businessId);
    return jsonOk({ ...status });
  } catch (error) {
    return mapBusinessError(error, "publishing-get");
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  try {
    validateCsrf(request);
    const { ownerUid } = await requireOwner();
    const { businessId } = await params;

    let body: { action?: string };
    try {
      body = (await request.json()) as { action?: string };
    } catch {
      return jsonError("Invalid request.", 400);
    }

    if (body.action === "publish") {
      const result = await publishWebsite(ownerUid, businessId);
      return jsonOk(result);
    }
    if (body.action === "unpublish") {
      await unpublishWebsite(ownerUid, businessId);
      return jsonOk({ unpublished: true });
    }
    return jsonError("Invalid request.", 400);
  } catch (error) {
    if (error instanceof PublishError) {
      return jsonError(error.message, error.status);
    }
    return mapBusinessError(error, "publishing-post");
  }
}
