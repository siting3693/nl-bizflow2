"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/shared/Brand";
import { PasswordField } from "@/components/shared/PasswordField";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { registerOwner } from "@/lib/auth/client-actions";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Owner registration (email/password). Google-based owner onboarding is
 * handled from the login page (sign in with Google → server reports whether
 * an owner profile exists). Registration requires email verification before
 * protected owner access.
 */
export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [verificationEmailSent, setVerificationEmailSent] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitError(null);

    const errors: typeof fieldErrors = {};
    if (!name.trim()) errors.name = "Enter your name.";
    if (!EMAIL_RE.test(email)) errors.email = "Enter a valid email address.";
    if (password.length < 8) errors.password = "Password must be at least 8 characters.";
    if (confirmPassword !== password) errors.confirmPassword = "Passwords do not match.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    const result = await registerOwner({
      email,
      password,
      displayName: name.trim(),
    });
    setLoading(false);

    if (!result.ok) {
      if (result.accountCreated) {
        setAccountCreated(true);
        if (result.pendingCreated) {
          setNeedsVerification(true);
          setVerificationEmailSent(result.verificationEmailSent === true);
        }
        setSubmitError(
          result.error ??
            "Your account was created, but owner setup needs attention."
        );
        return;
      }
      if (result.needsVerification) {
        router.push(`/verify-email?email=${encodeURIComponent(email)}`);
        return;
      }
      setSubmitError(result.error ?? "Registration failed. Please try again.");
      return;
    }
    setVerificationEmailSent(true);
    router.push(`/verify-email?email=${encodeURIComponent(email)}`);
  }

  if (needsVerification) {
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
            {submitError ? (
              <Alert variant="error" title="Account setup needs attention">
                {submitError}
              </Alert>
            ) : null}
            <Alert variant="info" title="Check your email">
              {verificationEmailSent ? (
                <>
                  We&apos;ve sent a verification link to <strong>{email}</strong>.
                  Please check your inbox and click the link to verify your account.
                </>
              ) : (
                <>
                  Your account is created. Use the verification page to request
                  an email, or contact support if owner setup could not be saved.
                </>
              )}
            </Alert>
            <Link
              href={`/verify-email?email=${encodeURIComponent(email)}${verificationEmailSent ? "" : "&emailSent=0"}`}
              className="w-full"
            >
              <Button className="w-full">Continue to verification</Button>
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col gap-6 py-8">
          <Stack gap={2} className="items-center text-center">
            <BrandMark size={40} />
            <PageHeading as="h2" className="text-2xl">
              Create your business account
            </PageHeading>
            <MutedText size="sm">
              Start managing your service business with NL BizFlow.
            </MutedText>
          </Stack>

          {submitError ? (
            <Alert
              variant="error"
              title={accountCreated ? "Account setup needs attention" : "Registration failed"}
            >
              {submitError}
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
            <Field label="Your name" required error={fieldErrors.name}>
              <Input
                value={name}
                autoComplete="name"
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Alex Tan"
              />
            </Field>
            <Field label="Email address" required error={fieldErrors.email}>
              <Input
                type="email"
                value={email}
                autoComplete="email"
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@business.com"
              />
            </Field>
            <PasswordField
              label="Password"
              helperText="At least 8 characters."
              error={fieldErrors.password}
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              name="password"
            />
            <PasswordField
              label="Confirm password"
              error={fieldErrors.confirmPassword}
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
              name="confirmPassword"
            />
            <Button type="submit" loading={loading} className="w-full">
              Create account
            </Button>
          </form>

          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <MutedText size="sm" className="text-center">
            Already have a Google account?{" "}
            <Link href="/login" className="font-semibold text-navy hover:underline">
              Sign in with Google on the login page
            </Link>
          </MutedText>

          <MutedText size="sm" className="text-center">
            Already registered?{" "}
            <Link href="/login" className="font-semibold text-navy hover:underline">
              Sign in
            </Link>
          </MutedText>
        </CardContent>
      </Card>
    </main>
  );
}
