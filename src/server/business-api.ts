import "server-only";
import { NextRequest } from "next/server";
import { validateCsrf } from "@/server/csrf";
import { requireOwner } from "@/server/guards";
import { jsonError } from "@/server/auth-errors";
import { parseJsonBody, z } from "@/server/request-validation";
import { SlugTakenError } from "@/server/business";
import { AuthzError, CsrfError } from "@/server/csrf";
import { FirebaseAdminConfigError } from "@/lib/firebase/admin";

/**
 * Shared plumbing for business API routes: CSRF validation, session + owner
 * guard, schema validation and uniform safe error mapping. Privileged
 * operations always derive the UID from the verified session.
 */

export const businessFormSchema = z.object({
  businessName: z.string().trim().min(2, "Enter a business name (2–100 characters).").max(100, "Business name must be at most 100 characters."),
  businessSlug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Web address must be at least 3 characters.")
    .max(48, "Web address must be at most 48 characters.")
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use only lowercase letters, numbers and single hyphens."),
  businessCategory: z.string().min(1),
  description: z.string().max(600).optional().nullable(),
  contactEmail: z.string().trim().toLowerCase().email("Enter a valid email address.").optional().nullable().or(z.literal("")),
  contactPhone: z
    .string()
    .trim()
    .max(30)
    .regex(/^[+()\-.\s\d]*$/, "Enter a valid phone number.")
    .optional()
    .nullable()
    .or(z.literal("")),
  address: z.string().max(200).optional().nullable(),
  timezone: z.string().min(1).max(64),
});

export const businessUpdateSchema = businessFormSchema.omit({ businessSlug: true });

/**
 * Run a guarded business endpoint: validates CSRF, requires an authenticated
 * active owner (from the session — never the request body), parses the body,
 * and maps errors to safe responses.
 */
export async function withOwnerBusinessApi<T extends z.ZodTypeAny>(
  request: NextRequest,
  schema: T,
  handler: (ctx: {
    ownerUid: string;
    body: z.infer<T>;
  }) => Promise<Response>
): Promise<Response> {
  try {
    validateCsrf(request);
    const { ownerUid } = await requireOwner();
    const body = await parseJsonBody(request, schema);
    if (!body) return jsonError("Invalid request. Check the form and try again.", 400);
    return await handler({ ownerUid, body });
  } catch (error) {
    return mapBusinessError(error, "business-api");
  }
}

/** Same as withOwnerBusinessApi for endpoints without a request body. */
export async function withOwnerBusinessApiNoBody(
  request: NextRequest,
  handler: (ctx: { ownerUid: string }) => Promise<Response>
): Promise<Response> {
  try {
    validateCsrf(request);
    const { ownerUid } = await requireOwner();
    return await handler({ ownerUid });
  } catch (error) {
    return mapBusinessError(error, "business-api");
  }
}

export function mapBusinessError(error: unknown, context: string): Response {
  if (error instanceof CsrfError) {
    return jsonError("Invalid or missing CSRF token.", 403);
  }
  if (error instanceof SlugTakenError) {
    return jsonError(error.message, 409);
  }
  if (error instanceof AuthzError) {
    return jsonError(error.message, error.status);
  }
  if (error instanceof FirebaseAdminConfigError) {
    console.error(`[business:${context}] server misconfigured:`, error.message);
    return jsonError("The service is not available right now. Please try again later.", 503);
  }
  console.error(`[business:${context}] unexpected error`, error);
  return jsonError("Something went wrong. Please try again.", 500);
}
