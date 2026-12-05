"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/shared/Brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Alert } from "@/components/ui/feedback";
import { PageHeading, MutedText } from "@/components/ui/typography";
import {
  checkOwnerProfile,
  completeOwnerVerification,
} from "@/lib/auth/client-actions";

export default function EmailVerifiedPage() {
  const [verified, setVerified] = useState(false);
  const [email, setEmail] = useState("");
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setEmail(readSessionValue("nlbf_verified_email") ?? "");
    setSyncMessage(readSessionValue("nlbf_verification_sync_error"));
    void checkOwnerProfile().then((result) => {
      if (!active) return;
      setChecking(false);
      setVerified(result.ok && result.emailVerified === true);
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleContinue() {
    if (loading || checking) return;
    setError(null);
    setLoading(true);
    const result = await completeOwnerVerification();
    setLoading(false);
    if (result.ok) {
      removeSessionValue("nlbf_verification_sync_error");
      window.location.assign("/owner");
      return;
    }
    if (result.signedOut) {
      window.location.assign(
        `/login?redirect=${encodeURIComponent("/email-verified")}`
      );
      return;
    }
    setError(result.error ?? "Could not confirm owner access. Please sign in again.");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col gap-6 py-8">
          <Stack gap={2} className="items-center text-center">
            <BrandMark size={40} />
            <PageHeading as="h2" className="text-2xl">
              {verified ? "Email Verified!" : "Verification confirmation"}
            </PageHeading>
          </Stack>

          {verified ? (
            <Alert variant="success" title="Email Verified!">
              Your email address{email ? ` (${email})` : ""} has been successfully
              verified. You can now continue to NL BizFlow.
            </Alert>
          ) : (
            <Alert variant="info" title="Confirm your account">
              {checking
                ? "Checking your verified session…"
                : "Sign in to confirm your email verification and continue securely."}
            </Alert>
          )}

          {syncMessage ? (
            <Alert variant="warning" title="Session needs attention">
              {syncMessage}
            </Alert>
          ) : null}
          {error ? (
            <Alert variant="error" title="Could not continue">
              {error}
            </Alert>
          ) : null}

          <Stack gap={3}>
            <Button
              onClick={handleContinue}
              loading={loading || checking}
              className="w-full"
            >
              OK / Return to Site
            </Button>
            {!verified && !checking ? (
              <MutedText size="sm" className="text-center">
                Need to verify your email?{" "}
                <Link
                  href={`/verify-email${email ? `?email=${encodeURIComponent(email)}` : ""}`}
                  className="font-semibold text-navy hover:underline"
                >
                  Return to email verification
                </Link>
              </MutedText>
            ) : null}
          </Stack>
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

function removeSessionValue(key: string): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(key);
    }
  } catch {
    // Session synchronization is confirmed server-side.
  }
}
