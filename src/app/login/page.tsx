"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BrandMark } from "@/components/shared/Brand";
import { PasswordField } from "@/components/shared/PasswordField";
import { GoogleButton } from "@/components/shared/GoogleButton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { PageHeading, MutedText } from "@/components/ui/typography";
import {
  linkGoogleAccountToAuthenticatedOwner,
  loginOwner,
  ownerGoogleSignIn,
} from "@/lib/auth/client-actions";
import type { AuthCredential } from "firebase/auth";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Owner login: email/password or Google. Both authenticate against the same
 * global Firebase project. Google sign-in reuses the same UID a person may
 * already have as a customer; if no owner profile exists, the user is
 * directed to registration (server-decided via owner-profile-check).
 */
export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [linkLoading, setLinkLoading] = useState(false);
  const [pendingGoogleCredential, setPendingGoogleCredential] =
    useState<AuthCredential | null>(null);
  const [googleUid, setGoogleUid] = useState<string | undefined>();
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkSuccess, setLinkSuccess] = useState(false);
  const redirectTo = safeRedirect(searchParams.get("redirect"), "/owner");

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitError(null);

    const errors: typeof fieldErrors = {};
    if (!EMAIL_RE.test(email)) errors.email = "Enter a valid email address.";
    if (!password) errors.password = "Enter your password.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    const result = await loginOwner(email, password, redirectTo);
    setLoading(false);

    if (!result.ok) {
      setSubmitError(result.error ?? "Sign-in failed. Please try again.");
      return;
    }
    router.push(result.redirectTo ?? redirectTo);
    router.refresh();
  }

  async function handleGoogle() {
    setSubmitError(null);
    setGoogleLoading(true);
    const result = await ownerGoogleSignIn();
    setGoogleLoading(false);

    if (result.requiresPasswordLink) {
      setPendingGoogleCredential(result.pendingCredential ?? null);
      setGoogleUid(result.uid);
      setLinkError(null);
      setSubmitError(null);
      return;
    }
    if (!result.ok) {
      setSubmitError(result.error ?? "Google sign-in failed. Please try again.");
      return;
    }
    if (result.hasOwnerProfile === false) {
      setGoogleUid(result.uid);
      setLinkError(null);
      return;
    }
    router.push(redirectTo);
    router.refresh();
  }

  async function handleLinkGoogle() {
    setLinkError(null);
    setLinkSuccess(false);
    setLinkLoading(true);
    const result = await linkGoogleAccountToAuthenticatedOwner(
      email,
      password,
      pendingGoogleCredential,
      googleUid
    );
    setLinkLoading(false);
    if (!result.ok) {
      setLinkError(result.error ?? "Could not link Google to this owner account.");
      return;
    }
    setLinkSuccess(true);
    router.push(redirectTo);
    router.refresh();
  }

  const forbidden = searchParams.get("error") === "forbidden";
  const googleNoProfile = searchParams.get("googleNoProfile") === "1";
  const linkMode = googleNoProfile || pendingGoogleCredential !== null || googleUid !== undefined;

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col gap-6 py-8">
          <Stack gap={2} className="items-center text-center">
            <BrandMark size={40} />
            <PageHeading as="h2" className="text-2xl">
              Sign in to NL BizFlow
            </PageHeading>
            <MutedText size="sm">For business owners and administrators.</MutedText>
          </Stack>

          {forbidden ? (
            <Alert variant="error" title="Access denied">
              You don&apos;t have permission to access that area. Sign in with an
              authorised account.
            </Alert>
          ) : null}
          {googleNoProfile || (linkMode && googleUid) ? (
            <Alert variant="info" title="Owner account needed">
              This Google identity does not currently have an authorized owner
              profile. To link it to an existing owner account, sign in with that
              account&apos;s email and password below. We will not merge accounts
              or grant owner access based on Google sign-in alone.
            </Alert>
          ) : null}
          {pendingGoogleCredential ? (
            <Alert variant="info" title="Confirm your existing account">
              Google is not linked to the account for this email yet. Authenticate
              with the existing email/password account to link providers while
              preserving its Firebase UID.
            </Alert>
          ) : null}

          {submitError ? (
            <Alert variant="error" title="Sign-in failed">
              {submitError}
            </Alert>
          ) : null}
          {linkError ? (
            <Alert variant="error" title="Google linking failed">
              {linkError}
            </Alert>
          ) : null}
          {linkSuccess ? (
            <Alert variant="success" title="Google linked">
              Google is linked to your existing owner account.
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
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
              error={fieldErrors.password}
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              name="password"
            />
            <div className="text-right">
              <Link
                href="/forgot-password"
                className="text-sm font-semibold text-navy hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <Button type="submit" loading={loading} className="w-full">
              Sign in
            </Button>
          </form>

          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">or</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <GoogleButton onClick={handleGoogle} loading={googleLoading} />
          {linkMode ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleLinkGoogle}
              loading={linkLoading}
              className="w-full"
            >
              Sign in and link Google
            </Button>
          ) : null}

          <MutedText size="sm" className="text-center">
            New to NL BizFlow?{" "}
            <Link href="/register" className="font-semibold text-navy hover:underline">
              Create a business account
            </Link>
          </MutedText>
        </CardContent>
      </Card>
    </main>
  );
}

function safeRedirect(value: string | null, fallback: string): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  return value;
}
