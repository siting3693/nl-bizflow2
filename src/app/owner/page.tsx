import { redirect } from "next/navigation";
import { requireOwnerPage } from "@/server/guards";
import { listOwnerBusinesses } from "@/server/business";

/**
 * /owner — Phase 5 entry point after authentication.
 * New owner (no businesses) → onboarding empty state with "Create Your First
 * Business". Existing owner → their business list.
 */
export default async function OwnerPage() {
  const { ownerUid } = await requireOwnerPage();
  await listOwnerBusinesses(ownerUid);

  redirect("/owner/businesses");
}
