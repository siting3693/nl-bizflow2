"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/shared/Brand";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Alert } from "@/components/ui/feedback";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { processEmailVerificationAction } from "@/lib/auth/client-actions";

export default function EmailActionPage() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function processAction() {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get("mode");
      const actionCode = params.get("oobCode") ?? undefined;
      if (mode !== "verifyEmail" || !actionCode) {
        setError("This verification link is incomplete or invalid.");
        return;
      }

      const result = await processEmailVerificationAction(actionCode);
      if (!active) return;
      if (!result.ok) {
        setError(result.error ?? "This verification link could not be processed.");
        return;
      }
      window.location.replace("/email-verified");
    }

    void processAction();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col gap-6 py-8">
          <Stack gap={2} className="items-center text-center">
            <BrandMark size={40} />
            <PageHeading as="h2" className="text-2xl">
              Processing email verification
            </PageHeading>
          </Stack>
          {error ? (
            <>
              <Alert variant="error" title="Verification link unavailable">
                {error}
              </Alert>
              <Link
                href="/verify-email"
                className="text-center text-sm font-semibold text-navy hover:underline"
              >
                Return to email verification
              </Link>
            </>
          ) : (
            <MutedText size="sm" className="text-center">
              Validating the link and updating your account. Please wait…
            </MutedText>
          )}
        </CardContent>
      </Card>
    </main>
  );
}