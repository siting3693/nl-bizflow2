import { requirePlatformAdminPage } from "@/server/guards";
import { PageContainer, Section, Stack, Card, CardContent } from "@/components/ui/layout";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { Badge } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/data-display";

/**
 * Protected platform-admin entry point. Access requires the server-verified
 * `platform_admin` custom claim — assigned only through the trusted Admin SDK
 * provisioning script. Non-administrators (including owners and customers)
 * are redirected with an access-denied signal; there is no public
 * registration path.
 */
export default async function PlatformAdminPage() {
  const session = await requirePlatformAdminPage();

  return (
    <main className="min-h-screen bg-warm-white">
      <PageContainer width="wide" className="py-10">
        <Stack gap={6}>
          <Stack gap={2}>
            <div className="flex items-center gap-3">
              <PageHeading as="h2">Platform administration</PageHeading>
              <Badge variant="info">Restricted</Badge>
            </div>
            <MutedText>
              Signed in as {session.identity.email ?? "administrator"} — access
              verified via server-side role claims.
            </MutedText>
          </Stack>

          <Card>
            <CardContent>
              <MutedText size="sm">
                This protected shell verifies the authorisation foundation. The
                full administration dashboard arrives in a later phase.
              </MutedText>
            </CardContent>
          </Card>

          <Section spacing="none">
            <EmptyState
              title="Administration tools arrive in a later phase"
              description="Business oversight features will appear here."
            />
          </Section>
        </Stack>
      </PageContainer>
    </main>
  );
}
