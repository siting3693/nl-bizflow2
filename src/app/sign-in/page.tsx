"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BrandMark } from "@/components/shared/Brand";
import { GoogleButton } from "@/components/shared/GoogleButton";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Alert } from "@/components/ui/feedback";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { customerGoogleSignIn } from "@/lib/auth/client-actions";

/**
 * Customer authentication entry point — Google ONLY.
 * No email/password fields by design (§6.1). Establishes a global session;
 * grants no owner/admin role. A `redirect` query parameter (path-only,
 * validated to start with "/") returns the customer to their destination.
 */
export default function CustomerSignInPage() {
  return (
    <Suspense fallback={null}>
      <CustomerSignInForm />
    </Suspense>
  );
}

function CustomerSignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Safe return destination: only same-site relative paths are honoured.
  const rawRedirect = searchParams.get("redirect") ?? "/";
  const redirectTo =
    rawRedirect.startsWith("/") &&
    !rawRedirect.startsWith("//") &&
    !rawRedirect.includes("\\")
      ? rawRedirect
      : "/";

  async function handleGoogle() {
    setError(null);
    setLoading(true);
    const result = await customerGoogleSignIn();
    setLoading(false);
    if (!result.ok) {
      setError(result.error ?? "Google sign-in failed. Please try again.");
      return;
    }
    router.push(redirectTo);
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col gap-6 py-10">
          <Stack gap={2} className="items-center text-center">
            <BrandMark size={44} />
            <PageHeading as="h2" className="text-2xl">
              Sign in to continue
            </PageHeading>
            <MutedText size="sm">
              Use your Google account. The same account works across all
              businesses on NL BizFlow.
            </MutedText>
          </Stack>

          {error ? (
            <Alert variant="error" title="Sign-in failed">
              {error}
            </Alert>
          ) : null}

          <GoogleButton onClick={handleGoogle} loading={loading} />
        </CardContent>
      </Card>
    </main>
  );
}
