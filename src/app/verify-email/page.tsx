"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/shared/Brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Alert } from "@/components/ui/feedback";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { resendVerificationEmail } from "@/lib/auth/client-actions";

const COOLDOWN_KEY = "nlbf_verification_resend_until";

export default function VerifyEmailPage() {
  const [email, setEmail] = useState("");
  const [resent, setResent] = useState(false);
  const [emailWasSent, setEmailWasSent] = useState<boolean | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cooldownUntil = useRef(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const candidate = params.get("email") ?? "";
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) setEmail(candidate);

    const status = readSessionValue("nlbf_verification_email_status");
    setEmailWasSent(status === "sent" ? true : status === "failed" ? false : null);
    setEmailError(readSessionValue("nlbf_verification_email_error"));
    setSetupError(readSessionValue("nlbf_verification_setup_error"));

    const updateCooldown = () => {
      const remaining = Math.max(
        0,
        Math.ceil((cooldownUntil.current - Date.now()) / 1000)
      );
      setCooldown(remaining);
    };
    cooldownUntil.current =
      Number(readSessionValue(COOLDOWN_KEY) ?? "0") || 0;
    updateCooldown();
    const timer = window.setInterval(updateCooldown, 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function handleResend() {
    if (sending || cooldown > 0) return;
    setError(null);
    setResent(false);
    setSending(true);
    const result = await resendVerificationEmail();
    setSending(false);
    if (!result.ok) {
      setError(result.error ?? "Could not send the verification email. Please try again.");
      return;
    }

    setResent(true);
    setEmailWasSent(true);
    setEmailError(null);
    setSetupError(null);
    cooldownUntil.current = Date.now() + 60_000;
    setCooldown(60);
    writeSessionValue(COOLDOWN_KEY, String(cooldownUntil.current));
    removeSessionValue("nlbf_verification_email_status");
    removeSessionValue("nlbf_verification_email_error");
    removeSessionValue("nlbf_verification_setup_error");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col gap-6 py-8">
          <Stack gap={2} className="items-center text-center">
            <BrandMark size={40} />
            <PageHeading as="h2" className="text-2xl">
              Verify your email address
            </PageHeading>
          </Stack>

          <Alert variant="info" title="Check your inbox">
            {emailWasSent === false ? (
              <>
                The initial email request could not be confirmed for{" "}
                <strong>{email || "your registered email address"}</strong>.
                Request another verification email below.
              </>
            ) : emailWasSent || resent ? (
              <>
                We&apos;ve sent a verification link to{" "}
                <strong>{email || "your registered email address"}</strong>.
                Please check your inbox and click the link to verify your account.
              </>
            ) : (
              <>
                If you registered recently, check your inbox for a verification
                link sent to <strong>{email || "your registered email address"}</strong>.
                Request a new email below if needed.
              </>
            )}
          </Alert>

          {emailWasSent && !resent ? (
            <Alert variant="success" title="Verification email requested">
              Firebase accepted the email request. Check your inbox and spam folder.
            </Alert>
          ) : null}
          {emailWasSent === false ? (
            <Alert variant="error" title="Email request needs attention">
              {emailError ??
                "We could not confirm the initial verification email request. Check the message above and try again below."}
            </Alert>
          ) : null}
          {setupError ? (
            <Alert variant="warning" title="Owner setup needs attention">
              {setupError}
            </Alert>
          ) : null}
          {error ? (
            <Alert variant="error" title="Could not resend email">
              {error}
            </Alert>
          ) : null}
          {resent ? (
            <Alert variant="success" title="Verification email requested">
              Firebase accepted the request. Check your inbox and spam folder.
            </Alert>
          ) : null}

          <Button
            onClick={handleResend}
            loading={sending}
            disabled={cooldown > 0}
            className="w-full"
          >
            {cooldown > 0
              ? `Resend available in ${cooldown} seconds`
              : "Resend Verification Email"}
          </Button>

          <MutedText size="sm" className="text-center">
            Wrong account?{" "}
            <Link href="/login" className="font-semibold text-navy hover:underline">
              Back to sign in
            </Link>
          </MutedText>
        </CardContent>
      </Card>
    </main>
  );
}

function readSessionValue(key: string): string | null {
  try {
    return typeof sessionStorage === "undefined"
      ? null
      : sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSessionValue(key: string, value: string): void {
  try {
    if (typeof sessionStorage !== "undefined") sessionStorage.setItem(key, value);
  } catch {
    // The in-memory cooldown remains active for this page session.
  }
}

function removeSessionValue(key: string): void {
  try {
    if (typeof sessionStorage !== "undefined") sessionStorage.removeItem(key);
  } catch {
    // These values only affect presentation.
  }
}
