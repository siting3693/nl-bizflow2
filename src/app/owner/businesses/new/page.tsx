import { requireOwnerPage } from "@/server/guards";
import { BusinessFormClient } from "@/features/owner/components/BusinessFormClient";

/**
 * /owner/businesses/new — business creation (Phase 5). Server guard first;
 * the form posts to /api/owner/businesses which atomically reserves the slug.
 */
export default async function NewBusinessPage() {
  const { ownerUid } = await requireOwnerPage();
  const { findOwnerProfile } = await import("@/server/guards");
  const profile = await findOwnerProfile(ownerUid);

  return <BusinessFormClient email={profile?.email ?? "owner account"} mode="create" />;
}
