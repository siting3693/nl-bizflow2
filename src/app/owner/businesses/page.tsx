import { requireOwnerPage } from "@/server/guards";
import { BusinessListClient } from "@/features/owner/components/BusinessListClient";
import { OnboardingClient } from "@/features/owner/components/OnboardingClient";

/**
 * /owner/businesses — "My Businesses" list (Phase 5). Server guard verifies
 * session + active owner profile before anything renders. Owners without a
 * business get the onboarding empty state; otherwise their business list.
 */
export default async function BusinessesPage() {
  const { ownerUid } = await requireOwnerPage();
  const { findOwnerProfile } = await import("@/server/guards");
  const profile = await findOwnerProfile(ownerUid);
  const { listOwnerBusinesses } = await import("@/server/business");
  const { active, deleted } = await listOwnerBusinesses(ownerUid);

  if (active.length === 0 && deleted.length === 0) {
    return <OnboardingClient email={profile?.email ?? "owner account"} />;
  }

  return <BusinessListClient email={profile?.email ?? "owner account"} />;
}
