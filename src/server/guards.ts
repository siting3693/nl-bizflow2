import "server-only";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSessionFrom, type Session } from "@/server/session";
import { AuthzError } from "@/server/csrf";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS, type OwnerProfile } from "@/types/firestore";

/**
 * Server-side authorisation guards. Deny by default.
 *
 * Role model: Firebase identity is global; application roles are stored in
 * trusted server-side Firestore records (ownerProfiles) and, for platform
 * admins, in a custom claim on the Auth user. The same UID may hold multiple
 * roles simultaneously — holding one never grants another.
 */

export interface OwnerContext {
  session: Session;
  ownerUid: string;
  /** Business association arrives in Phase 5; null until then. */
  businessId: string | null;
}

/** Trusted owner profile lookup. */
export async function findOwnerProfile(
  ownerUid: string
): Promise<OwnerProfile | null> {
  const doc = await getAdminDb()
    .collection(COLLECTIONS.ownerProfiles)
    .doc(ownerUid)
    .get();
  if (!doc.exists) return null;
  return doc.data() as OwnerProfile;
}

/**
 * Owner guard: valid session + active trusted owner profile. Authentication
 * alone (customer or otherwise) never grants owner access.
 * The owner may have no business yet (businessId null) — that is a valid state.
 */
export async function requireOwnerFrom(
  cookieSource: Parameters<typeof getSessionFrom>[0]
): Promise<OwnerContext> {
  const session = await getSessionFrom(cookieSource);
  if (!session) throw new AuthzError("Not authenticated", 401);

  const profile = await findOwnerProfile(session.identity.uid);
  if (!profile || profile.status !== "active") {
    throw new AuthzError("Owner access not provisioned", 403);
  }

  return {
    session,
    ownerUid: session.identity.uid,
    businessId: profile.businessId ?? null,
  };
}

export async function requireOwner(): Promise<OwnerContext> {
  const cookieStore = await cookies();
  return requireOwnerFrom(cookieStore);
}

export async function requirePlatformAdmin(): Promise<Session> {
  const cookieStore = await cookies();
  const { requirePlatformAdminFrom } = await import("@/server/csrf");
  return requirePlatformAdminFrom(cookieStore);
}

/* ── Page-level redirect helpers ─────────────────────────────── */

export async function requireOwnerPage(): Promise<OwnerContext> {
  try {
    return await requireOwner();
  } catch (error) {
    if (error instanceof AuthzError) {
      if (error.status === 403) {
        redirect("/login?error=forbidden");
      }
      if (error.status === 401) {
        redirect("/login");
      }
    }
    throw error;
  }
}

export async function requirePlatformAdminPage(): Promise<Session> {
  try {
    return await requirePlatformAdmin();
  } catch {
    redirect("/login?error=forbidden");
  }
}
