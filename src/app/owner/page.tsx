import { requireOwnerPage } from "@/server/guards";
import { OwnerShell } from "@/features/owner/components/OwnerShell";

/**
 * Protected owner route. The server guard verifies a valid session cookie
 * and active trusted owner profile. Email verification is required to
 * activate a new owner registration, not to sign in to an existing account.
 * Authentication alone — including a customer Google identity — never
 * passes this guard.
 */
export default async function OwnerPage() {
  const { ownerUid, businessId } = await requireOwnerPage();

  // Email displayed from the server-verified profile, never the client.
  const { findOwnerProfile } = await import("@/server/guards");
  const profile = await findOwnerProfile(ownerUid);

  return (
    <OwnerShell
      email={profile?.email ?? "owner account"}
      businessId={businessId}
    />
  );
}
