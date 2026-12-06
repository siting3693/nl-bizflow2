"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, Section, Stack, Card, CardContent } from "@/components/ui/layout";
import { PageHeading, SectionHeading, MutedText } from "@/components/ui/typography";
import { Badge } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/data-display";
import { logout } from "@/lib/auth/client-actions";

/**
 * Owner authenticated shell (Phase 4: authorization demonstration only).
 * Rendered only after the server guard `requireOwnerPage()` passes — meaning
 * a verified session AND an active trusted owner profile. Business modules
 * and onboarding arrive in Phase 5; an owner without a business sees a
 * clear "no business yet" state and their identity/role is unaffected.
 */
export function OwnerShell({
  email,
  businessId,
}: {
  email: string;
  businessId: string | null;
}) {
  const router = useRouter();

  async function handleLogout() {
    await logout();
    router.push("/login");
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-warm-white">
      <header className="border-b border-border bg-surface">
        <PageContainer width="wide" className="flex h-16 items-center justify-between">
          <span className="font-heading text-lg font-bold text-navy">NL BizFlow</span>
          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut aria-hidden="true" className="h-4 w-4" />
            Log out
          </Button>
        </PageContainer>
      </header>

      <PageContainer width="wide" className="py-10">
        <Stack gap={6}>
          <Stack gap={2}>
            <PageHeading as="h2">Owner dashboard</PageHeading>
            <MutedText>Signed in as {email}</MutedText>
          </Stack>

          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <SectionHeading as="h4">Business</SectionHeading>
                {businessId ? (
                  <Badge variant="success">Connected</Badge>
                ) : (
                  <Badge variant="pending">No business yet</Badge>
                )}
              </div>
              <MutedText size="sm">
                {businessId
                  ? "Business management modules will appear here in upcoming phases."
                  : "Your owner account is active. Business creation and association will be available in the next phase — your account and role are unaffected in the meantime."}
              </MutedText>
            </CardContent>
          </Card>

          <Section spacing="none">
            <EmptyState
              title="Dashboard modules arrive in upcoming phases"
              description="Requests, appointments, invoices and analytics will appear here once your business setup is complete."
            />
          </Section>
        </Stack>
      </PageContainer>
    </main>
  );
}
