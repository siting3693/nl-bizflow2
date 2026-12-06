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
  const [checking, setChecking] = useState(true);
  const [emailVerified, setEmailVerified] = useState(false);
  const [ownerProfileExists, setOwnerProfileExists] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void checkOwnerProfile().then((profile) => {
      if (!active) return;
      setChecking(false);
      setSignedIn(profile.ok);
      setEmailVerified(profile.ok && profile.emailVerified === true);
      setOwnerProfileExists(profile.ok && profile.exists);
      if (!profile.ok && profile.error) setError(profile.error);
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
              {emailVerified ? "Email Verified!" : "Email Verification"}
            </PageHeading>
          </Stack>

          {emailVerified ? (
            <Alert variant="success" title="Email Verified!">
              Your email address has been successfully verified. You can now
              continue to NL BizFlow.
            </Alert>
          ) : (
            <Alert variant="info" title="Confirm your account">
              {checking
                ? "Checking your verified session…"
                : signedIn
                  ? "Your email verification has not yet been confirmed by the server."
                  : "Sign in to confirm your verification and continue securely."}
            </Alert>
          )}

          {emailVerified && !ownerProfileExists ? (
            <Alert variant="info" title="Owner setup pending">
              Your email is verified. Continue to let the server confirm your
              pending owner registration before granting dashboard access.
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
            {(!emailVerified || error) && !checking ? (
              <MutedText size="sm" className="text-center">
                Need another verification link?{" "}
                <Link
                  href="/verify-email"
                  className="font-semibold text-navy hover:underline"
                >
                  Return to email verification
                </Link>
                {!signedIn ? (
                  <>
                    {" "}or{" "}
                    <Link
                      href="/login?redirect=%2Femail-verified"
                      className="font-semibold text-navy hover:underline"
                    >
                      sign in
                    </Link>
                  </>
                ) : null}
              </MutedText>
            ) : null}
          </Stack>
        </CardContent>
      </Card>
    </main>
  );
}