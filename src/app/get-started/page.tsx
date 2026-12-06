import { ROUTES } from "@/config/app";
import PlaceholderPage from "@/components/shared/PlaceholderPage";

/**
 * Temporary destination for the marketing "Get Started" CTAs. Owner
 * registration is available at /register; business creation/onboarding
 * arrives in Phase 5, so this page bridges visitors to the real flows.
 */
export default function GetStartedPage() {
  return (
    <PlaceholderPage
      title="Get Started"
      description={`Business onboarding for NL BizFlow arrives in an upcoming phase. Meanwhile: owner registration is open at /register, and existing owners can sign in at /login. This page is the destination of the "${ROUTES.home}" call-to-action.`}
    />
  );
}
