import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonOk, jsonError } from "@/server/auth-errors";
import { mapBusinessError } from "@/server/business-api";
import { requireOwner } from "@/server/guards";
import { validateCsrf } from "@/server/csrf";
import { parseJsonBody } from "@/server/request-validation";
import {
  getWebsiteConfiguration,
  selectWebsiteTemplate,
  saveWebsiteConfiguration,
  WebsiteConfigError,
  listTemplates,
} from "@/server/website";

/**
 * Website configuration API (Phase 6), scoped to one business:
 *   GET    ?mode=config|templates
 *   POST   { action: "select-template" | "save", ... }
 */

const selectSchema = z.object({
  action: z.literal("select-template"),
  templateId: z.enum(["modern-professional", "elegant-minimal", "friendly-local"]),
});

const saveSchema = z.object({
  action: z.literal("save"),
  configuration: z.unknown(),
});

function mapWebsiteError(error: unknown, context: string): Response {
  if (error instanceof WebsiteConfigError) {
    return jsonError(error.message, error.status);
  }
  return mapBusinessError(error, context);
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  try {
    const { ownerUid } = await requireOwner();
    const { businessId } = await params;
    const mode = request.nextUrl.searchParams.get("mode") ?? "config";

    if (mode === "templates") {
      return jsonOk({ templates: listTemplates() });
    }
    const configuration = await getWebsiteConfiguration(ownerUid, businessId);
    return jsonOk({ configuration });
  } catch (error) {
    return mapWebsiteError(error, "website-get");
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

    const body = await parseJsonBody(request, z.discriminatedUnion("action", [selectSchema, saveSchema]));
    if (!body) return jsonError("Invalid request.", 400);

    if (body.action === "select-template") {
      const configuration = await selectWebsiteTemplate(ownerUid, businessId, body.templateId);
      return jsonOk({ configuration });
    }

    const configuration = await saveWebsiteConfiguration(ownerUid, businessId, body.configuration);
    return jsonOk({ configuration });
  } catch (error) {
    return mapWebsiteError(error, "website-post");
  }
}
