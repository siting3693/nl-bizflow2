"use client";

import { useState } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/shared/Brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { resetOwnerPassword } from "@/lib/auth/client-actions";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Owner password reset request. Generic confirmation — no account enumeration. */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    setSubmitError(null);
    setSubmitErrorCode(null);
    if (!EMAIL_RE.test(email)) {
      setFieldError("Enter a valid email address.");
      return;
    }
    setFieldError(undefined);
    setLoading(true);
    const result = await resetOwnerPassword(email);
    setLoading(false);
    if (!result.ok) {
      setSubmitError(result.error ?? "Could not send the reset email. Please try again.");
      setSubmitErrorCode(result.code ?? null);
      return;
    }
    setSubmitted(true);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col gap-6 py-8">
          <Stack gap={2} className="items-center text-center">
            <BrandMark size={40} />
            <PageHeading as="h2" className="text-2xl">
              Reset your password
            </PageHeading>
            <MutedText size="sm">
              Enter your account email and we&apos;ll send you a reset link.
            </MutedText>
          </Stack>

          {submitError ? (
            <Alert
              variant="error"
              title={
                submitErrorCode === "auth/user-not-found"
                  ? "Account Not Found"
                  : "Request failed"
              }
            >
              {submitError}
            </Alert>
          ) : null}

          {submitted ? (
            <Alert variant="success" title="Check your inbox">
              If an account exists for that email, a password reset link has been
              sent. It may take a few minutes to arrive.
            </Alert>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
              <Field label="Email address" required error={fieldError}>
                <Input
                  type="email"
                  value={email}
                  autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@business.com"
                />
              </Field>
              <Button type="submit" loading={loading} className="w-full">
                Send reset link
              </Button>
            </form>
          )}

          <MutedText size="sm" className="text-center">
            Remembered it?{" "}
            <Link href="/login" className="font-semibold text-navy hover:underline">
              Back to sign in
            </Link>
          </MutedText>
        </CardContent>
      </Card>
    </main>
  );
}
