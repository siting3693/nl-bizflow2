import { NextRequest } from "next/server";
import { jsonOk, jsonError } from "@/server/auth-errors";
import { mapBusinessError } from "@/server/business-api";
import { requireOwner } from "@/server/guards";
import { validateCsrf } from "@/server/csrf";
import {
  serviceActionSchema,
  listServices,
  createService,
  updateService,
  setServiceStatus,
  reorderServices,
  saveServiceForm,
  ServiceError,
} from "@/server/services";

/**
 * Service management API (Phase 8), scoped to one business:
 *   GET  → list all services (owner-facing, ordered)
 *   POST → single action endpoint with a discriminated `action` field:
 *            create | update | set-status | reorder | save-form
 *
 * All mutations are CSRF-protected; the owner UID always comes from the
 * verified session, never the body. Services live under
 * businesses/{businessId}/services — authorisation is enforced in server
 * code via requireBusinessMembership (Firestore rules deny client access).
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  try {
    const { ownerUid } = await requireOwner();
    const { businessId } = await params;
    const services = await listServices(ownerUid, businessId);
    return jsonOk({ services });
  } catch (error) {
    return mapBusinessError(error, "services-get");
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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError("Invalid request.", 400);
    }

    const parsed = serviceActionSchema.safeParse(body);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return jsonError(
        first?.message ?? "Invalid request. Check the form and try again.",
        400
      );
    }
    const action = parsed.data;

    switch (action.action) {
      case "create": {
        const service = await createService(ownerUid, businessId, action);
        return jsonOk({ service });
      }
      case "update": {
        const serviceId = (body as { serviceId?: string }).serviceId;
        if (!serviceId) return jsonError("Missing service reference.", 400);
        const service = await updateService(ownerUid, businessId, serviceId, action);
        return jsonOk({ service });
      }
      case "set-status": {
        const serviceId = (body as { serviceId?: string }).serviceId;
        if (!serviceId) return jsonError("Missing service reference.", 400);
        const service = await setServiceStatus(ownerUid, businessId, serviceId, action.status);
        return jsonOk({ service });
      }
      case "reorder": {
        await reorderServices(ownerUid, businessId, action.serviceIds);
        const services = await listServices(ownerUid, businessId);
        return jsonOk({ services });
      }
      case "save-form": {
        const serviceId = (body as { serviceId?: string }).serviceId;
        if (!serviceId) return jsonError("Missing service reference.", 400);
        const result = await saveServiceForm(ownerUid, businessId, serviceId, action.fields, {
          formTitle: action.formTitle,
          formDescription: action.formDescription,
          formSubmitLabel: action.formSubmitLabel,
        });
        return jsonOk({ service: result.service, versionId: result.versionId });
      }
    }
  } catch (error) {
    if (error instanceof ServiceError) {
      return jsonError(error.message, error.status);
    }
    return mapBusinessError(error, "services-post");
  }
}
