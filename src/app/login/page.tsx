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
import { safeInternalPath } from "@/lib/utils";
import {
  linkGoogleToOwner,
  loginOwner,
  ownerGoogleSignIn,
} from "@/lib/auth/client-actions";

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
  const redirectTo = safeInternalPath(searchParams.get("redirect"), "/owner");
  const [email, setEmail] = useState(() => searchParams.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (loading || googleLoading) return;
    setSubmitError(null);

    const errors: typeof fieldErrors = {};
    if (!EMAIL_RE.test(email)) errors.email = "Enter a valid email address.";
    if (!password) errors.password = "Enter your password.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    const result = await loginOwner(email, password);
    setLoading(false);

    if (!result.ok) {
      if (result.needsVerification) {
        router.push(`/verify-email?email=${encodeURIComponent(email)}`);
        return;
      }
      setSubmitError(result.error ?? "Sign-in failed. Please try again.");
      return;
    }
    if (!result.hasOwnerProfile && !linkingGoogle && redirectTo !== "/email-verified") {
      setSubmitError("This account does not have an active owner profile.");
      return;
    }
    if (searchParams.get("linkGoogle") === "1") {
      if (!result.hasOwnerProfile) {
        setSubmitError("This account does not have an active owner profile to link.");
        return;
      }
      setLoading(true);
      const link = await linkGoogleToOwner();
      setLoading(false);
      if (!link.ok) {
        setSubmitError(link.error ?? "Could not link Google to this account.");
        return;
      }
    }
    window.location.assign(redirectTo);
  }

  async function handleGoogle() {
    if (loading || googleLoading) return;
    setSubmitError(null);
    setGoogleLoading(true);
    const result = await ownerGoogleSignIn();
    setGoogleLoading(false);

    if (!result.ok) {
      if (result.needsPasswordLink) {
        const emailParam =
          result.conflictEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.conflictEmail)
            ? `&email=${encodeURIComponent(result.conflictEmail)}`
            : "";
        router.push(`/login?linkGoogle=1${emailParam}`);
        return;
      }
      setSubmitError(result.error ?? "Google sign-in failed. Please try again.");
      return;
    }
    if (result.hasOwnerProfile === false) {
      // Same Google identity, no owner profile yet → route to registration.
      // The customer identity/UID is untouched by this navigation.
      router.push("/login?googleNoProfile=1");
      return;
    }
    window.location.assign(redirectTo);
  }

  const forbidden = searchParams.get("error") === "forbidden";
  const googleNoProfile = searchParams.get("googleNoProfile") === "1";
  const linkingGoogle = searchParams.get("linkGoogle") === "1";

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
          {googleNoProfile ? (
            <Alert variant="info" title="Owner account needed">
              Your Google account is signed in, but it doesn&apos;t have an owner
              account yet. Register below — your existing identity and customer
              access are unaffected.
            </Alert>
          ) : null}
          {linkingGoogle ? (
            <Alert variant="info" title="Link Google securely">
              Google belongs to an account that uses a different sign-in method.
              Sign in below with the existing email/password account. We will
              link Google only after Firebase confirms that password.
            </Alert>
          ) : null}

          {submitError ? (
            <Alert variant="error" title="Sign-in failed">
              {submitError}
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

          <GoogleButton
            onClick={handleGoogle}
            loading={googleLoading}
            disabled={loading || googleLoading}
          />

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
