"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/shared/Brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Alert } from "@/components/ui/feedback";
import { PageHeading, MutedText } from "@/components/ui/typography";
import {
  sendVerificationEmail,
  resendVerificationEmail,
  refreshSessionAfterVerification,
} from "@/lib/auth/client-actions";

/**
 * Email-verification state page for email/password owner accounts.
 * Flow: user registers/logs in unverified → the session route returns
 * EMAIL_VERIFICATION_REQUIRED → user lands here with ?email=. Provides
 * resend (rate-limited by disabled state) and a continuation action.
 *
 * The continuation calls the server with a FRESH Firebase token after
 * reloading the user's profile from Firebase — the server, not the client,
 * decides whether the verified claim now allows a session. No password is
 * ever retained in the browser.
 */
export default function VerifyEmailPage() {
  const email = useEmailFromSearch();
  const [resent, setResent] = useState(false);
  const [resendDisabled, setResendDisabled] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleVerifyEmail() {
    setError(null);
    setSending(true);
    const result = await sendVerificationEmail();
    setSending(false);
    if (!result.ok) {
      setError(result.error ?? "Could not send the verification email.");
      return;
    }
    setSent(true);
    setResendDisabled(true);
    setTimeout(() => setResendDisabled(false), 60_000);
  }

  async function handleResend() {
    setError(null);
    const result = await resendVerificationEmail();
    if (!result.ok) {
      setError(result.error ?? "Could not resend the verification email.");
      return;
    }
    setResent(true);
    // Simple abuse guard: one resend per minute.
    setResendDisabled(true);
    setTimeout(() => setResendDisabled(false), 60_000);
  }

  async function handleContinue() {
    setError(null);
    setChecking(true);
    // Reload the Firebase user profile (picks up email_verified) and
    // re-exchange a fresh token. Server decides.
    const result = await refreshSessionAfterVerification();
    setChecking(false);
    if (result.ok) {
      window.location.assign("/owner");
    } else if (result.signedOut) {
      // No Firebase session in this browser (e.g. page was reopened).
      window.location.assign("/login");
    } else {
      setError(
        "Your email is not verified yet. Click the link in the email first, then try again."
      );
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col gap-6 py-8">
          <Stack gap={2} className="items-center text-center">
            <BrandMark size={40} />
            <PageHeading as="h2" className="text-2xl">
              Verify your email
            </PageHeading>
          </Stack>

          <Alert variant="info" title="Action needed">
            A verification link will be sent to <strong>{email || "your email"}</strong>.
            Click <strong>Verify Email</strong>, then open the link from your inbox.
            Protected owner access is granted only after verification is confirmed.
          </Alert>

          {sent ? (
            <Alert variant="success" title="Verification email sent">
              If Firebase accepted the request, check your inbox and spam folder.
            </Alert>
          ) : null}
          {resent ? <Alert variant="success" title="Verification email resent" /> : null}
          {error ? (
            <Alert variant="error" title="Not verified yet">
              {error}
            </Alert>
          ) : null}

          <Stack gap={3}>
            <Button
              onClick={handleVerifyEmail}
              loading={sending}
              className="w-full"
            >
              Verify Email
            </Button>
            <Button
              variant="outline"
              onClick={handleResend}
              disabled={resendDisabled}
              className="w-full"
            >
              {resendDisabled ? "Resend available in 1 minute" : "Resend verification email"}
            </Button>
            <Button onClick={handleContinue} loading={checking} className="w-full">
              I&apos;ve verified — continue
            </Button>
            <MutedText size="sm" className="text-center">
              Wrong account?{" "}
              <Link href="/login" className="font-semibold text-navy hover:underline">
                Back to sign in
              </Link>
            </MutedText>
          </Stack>
        </CardContent>
      </Card>
    </main>
  );
}

function useEmailFromSearch(): string {
  const [email, setEmail] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const value = params.get("email") ?? "";
    // Display-only value; validated to a loose email shape to avoid injection.
    setEmail(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : "");
  }, []);
  return email;
}
