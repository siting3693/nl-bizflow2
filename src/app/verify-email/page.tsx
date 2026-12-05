"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/shared/Brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Alert } from "@/components/ui/feedback";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { resendVerificationEmail } from "@/lib/auth/client-actions";

/**
 * Email-verification state page for email/password owner accounts.
 * Verification is completed by the email action link; this page supports a
 * rate-limited resend only.
 */
export default function VerifyEmailPage() {
  const { email, initialEmailSent } = useEmailFromSearch();
  const [resent, setResent] = useState(false);
  const [resendDisabled, setResendDisabled] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleResend() {
    if (resending || resendDisabled) return;
    setError(null);
    setResending(true);
    setResendDisabled(true);
    setTimeout(() => setResendDisabled(false), 60_000);
    const result = await resendVerificationEmail();
    setResending(false);
    if (!result.ok) {
      setError(result.error ?? "Could not resend the verification email.");
      return;
    }
    setResent(true);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col gap-6 py-8">
          <Stack gap={2} className="items-center text-center">
            <BrandMark size={40} />
            <PageHeading as="h2" className="text-2xl">
              Verify Your Email Address
            </PageHeading>
          </Stack>

          <Alert variant="info" title="Check your inbox">
            {initialEmailSent ? (
              <>
                We&apos;ve sent a verification link to{" "}
                <strong>{email || "your email address"}</strong>. Please check
                your inbox and click the link to verify your account.
              </>
            ) : (
              <>
                We could not confirm that the verification email was sent.
                Request a new link below and check your inbox.
              </>
            )}
          </Alert>

          {resent ? <Alert variant="success" title="Verification email resent" /> : null}
          {error ? (
            <Alert variant="error" title="Not verified yet">
              {error}
            </Alert>
          ) : null}

          <Stack gap={3}>
            <Button
              variant="outline"
              onClick={handleResend}
              disabled={resendDisabled || resending}
              loading={resending}
              className="w-full"
            >
              {resendDisabled ? "Resend available in 1 minute" : "Resend Verification Email"}
            </Button>
            <MutedText size="sm" className="text-center">
              Already verified?{" "}
              <Link href="/login" className="font-semibold text-navy hover:underline">
                Sign in to continue
              </Link>
            </MutedText>
          </Stack>
        </CardContent>
      </Card>
    </main>
  );
}

function useEmailFromSearch(): { email: string; initialEmailSent: boolean } {
  const [email, setEmail] = useState("");
  const [initialEmailSent, setInitialEmailSent] = useState(true);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const value = params.get("email") ?? "";
    // Display-only value; validated to a loose email shape to avoid injection.
    setEmail(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : "");
    setInitialEmailSent(params.get("emailSent") !== "0");
  }, []);
  return { email, initialEmailSent };
}
