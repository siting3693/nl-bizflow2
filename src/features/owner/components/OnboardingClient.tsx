"use client";

import Link from "next/link";
import { Building2, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, Card, CardContent, Stack } from "@/components/ui/layout";
import { PageHeading, MutedText, SectionHeading } from "@/components/ui/typography";
import { EmptyState } from "@/components/ui/data-display";
import { OwnerNav } from "@/features/owner/components/OwnerNav";

/**
 * Onboarding empty state: an authenticated owner with no businesses. The
 * "Create Your First Business" action opens the business creation page.
 */
export function OnboardingClient({ email }: { email: string }) {
  return (
    <main className="min-h-screen bg-warm-white">
      <OwnerNav email={email} />
      <PageContainer width="wide" className="py-10">
        <Stack gap={6}>
          <div>
            <PageHeading as="h2">Welcome to NL BizFlow</PageHeading>
            <MutedText>Signed in as {email}</MutedText>
          </div>

          <EmptyState
            icon={<Building2 className="h-8 w-8" />}
            title="Create your first business"
            description="Your owner account is active. Set up your business profile to start managing services, requests and appointments."
            action={
              <Link href="/owner/businesses/new">
                <Button size="lg">
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  Create Your First Business
                </Button>
              </Link>
            }
          />

          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Sparkles aria-hidden="true" className="h-4 w-4 text-primary" />
                <SectionHeading as="h4">What happens next</SectionHeading>
              </div>
              <MutedText size="sm">
                After creating your business you will be able to manage its information, add more
                businesses under the same owner account, and switch between them at any time.
                Each business gets its own services with request forms and a publishable website.
              </MutedText>
            </CardContent>
          </Card>
        </Stack>
      </PageContainer>
    </main>
  );
}
