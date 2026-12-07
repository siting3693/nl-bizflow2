"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Globe, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, Card, CardContent, Stack } from "@/components/ui/layout";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { Alert } from "@/components/ui/feedback";
import { Field, Input, Textarea, Select } from "@/components/ui/form";
import {
  BUSINESS_CATEGORIES,
} from "@/lib/business/constants";
import { suggestSlug, validateSlugFormat } from "@/lib/business/slug";
import {
  checkSlugAvailability,
  createBusiness,
  updateBusiness,
} from "@/lib/business/client-actions";
import { OwnerNav } from "@/features/owner/components/OwnerNav";

type SlugStatus =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "available" }
  | { state: "unavailable"; reason?: string };

const TIMEZONES = (Intl.supportedValuesOf ? Intl.supportedValuesOf("timeZone") : []) as string[];

/**
 * Business creation form (Phase 5 onboarding). Live slug suggestion and
 * availability feedback are advisory; the server re-validates everything and
 * reserves the slug atomically on submit.
 */
export function BusinessFormClient({
  email,
  mode,
  business,
}: {
  email: string;
  mode: "create" | "edit";
  business?: {
    businessId: string;
    businessName: string;
    businessSlug: string;
    businessCategory: string;
    description: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    address: string | null;
    timezone: string;
  };
}) {
  const router = useRouter();
  const browserTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      return "UTC";
    }
  }, []);

  const [businessName, setBusinessName] = useState(business?.businessName ?? "");
  const [businessSlug, setBusinessSlug] = useState(business?.businessSlug ?? "");
  const [slugEdited, setSlugEdited] = useState(mode === "edit");
  const [businessCategory, setBusinessCategory] = useState(business?.businessCategory ?? "");
  const [description, setDescription] = useState(business?.description ?? "");
  const [contactEmail, setContactEmail] = useState(business?.contactEmail ?? "");
  const [contactPhone, setContactPhone] = useState(business?.contactPhone ?? "");
  const [address, setAddress] = useState(business?.address ?? "");
  const [timezone, setTimezone] = useState(business?.timezone ?? browserTz);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [slugStatus, setSlugStatus] = useState<SlugStatus>({ state: "idle" });
  const slugTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Suggest a slug from the name until the owner edits the slug manually.
  useEffect(() => {
    if (!slugEdited && mode === "create") {
      setBusinessSlug(suggestSlug(businessName));
    }
  }, [businessName, slugEdited, mode]);

  // Debounced live availability check (advisory only).
  useEffect(() => {
    if (mode === "edit") return;
    if (slugTimer.current) clearTimeout(slugTimer.current);
    const format = validateSlugFormat(businessSlug);
    if (!format.valid) {
      setSlugStatus({ state: "unavailable", reason: format.error });
      return;
    }
    setSlugStatus({ state: "checking" });
    slugTimer.current = setTimeout(async () => {
      const result = await checkSlugAvailability(businessSlug);
      setSlugStatus(
        result.available
          ? { state: "available" }
          : { state: "unavailable", reason: result.reason }
      );
    }, 450);
    return () => {
      if (slugTimer.current) clearTimeout(slugTimer.current);
    };
  }, [businessSlug, mode]);

  function validate(): boolean {
    const errors: Record<string, string> = {};
    if (businessName.trim().length < 2 || businessName.trim().length > 100) {
      errors.businessName = "Enter a business name (2–100 characters).";
    }
    if (!businessCategory) {
      errors.businessCategory = "Choose a business category.";
    }
    const format = validateSlugFormat(businessSlug.trim());
    if (mode === "create" && !format.valid) {
      errors.businessSlug = format.error ?? "Enter a valid web address.";
    }
    if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      errors.contactEmail = "Enter a valid email address.";
    }
    if (contactPhone && !/^[+()\-.\s\d]{6,30}$/.test(contactPhone.trim())) {
      errors.contactPhone = "Enter a valid phone number.";
    }
    if (description.length > 600) {
      errors.description = "Description must be at most 600 characters.";
    }
    if (!timezone) {
      errors.timezone = "Choose a timezone.";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setServerError(null);
    setSuccess(null);
    if (!validate()) return;
    setSubmitting(true);
    const values = {
      businessName: businessName.trim(),
      businessSlug: businessSlug.trim(),
      businessCategory,
      description: description.trim(),
      contactEmail: contactEmail.trim(),
      contactPhone: contactPhone.trim(),
      address: address.trim(),
      timezone,
    };
    const result =
      mode === "create"
        ? await createBusiness(values)
        : await updateBusiness(business!.businessId, values);
    setSubmitting(false);
    if (result.ok) {
      if (mode === "create") {
        setSuccess("Business created successfully. Redirecting…");
        router.push(`/owner/businesses/${result.business!.businessId}?created=1`);
        router.refresh();
      } else {
        setSuccess("Changes saved successfully.");
        router.refresh();
      }
    } else {
      setServerError(result.error ?? "Something went wrong. Your unsaved input is preserved below.");
    }
  }

  const slugIndicator =
    mode === "create" ? (
      <div className="flex items-center gap-1.5 text-sm" aria-live="polite">
        {slugStatus.state === "checking" ? (
          <>
            <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
            <span className="text-muted-foreground">Checking availability…</span>
          </>
        ) : slugStatus.state === "available" ? (
          <>
            <Check aria-hidden="true" className="h-3.5 w-3.5 text-success" />
            <span className="text-success">/b/{businessSlug} is available</span>
          </>
        ) : slugStatus.state === "unavailable" ? (
          <>
            <X aria-hidden="true" className="h-3.5 w-3.5 text-danger" />
            <span className="text-danger">{slugStatus.reason ?? "Not available"}</span>
          </>
        ) : null}
      </div>
    ) : (
      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Globe aria-hidden="true" className="h-3.5 w-3.5" />
        Public web address: <span className="font-mono">/b/{businessSlug}</span> (fixed)
      </div>
    );

  return (
    <main className="min-h-screen bg-warm-white">
      <OwnerNav email={email} />
      <PageContainer className="py-10">
        <Stack gap={6}>
          <div className="flex items-center gap-3">
            <Link href="/owner/businesses" aria-label="Back to my businesses">
              <Button variant="outline" size="sm">
                <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                Back
              </Button>
            </Link>
            <div>
              <PageHeading as="h2">
                {mode === "create" ? "Create a business" : "Edit business information"}
              </PageHeading>
              <MutedText>
                {mode === "create"
                  ? "This information builds your business profile. You can edit it later."
                  : "Update your business profile. The web address stays fixed."}
              </MutedText>
            </div>
          </div>

          {success ? <Alert variant="success" title={success} /> : null}
          {serverError ? (
            <Alert variant="error" title="Could not save">
              {serverError}
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit} noValidate>
            <Card>
              <CardContent className="flex flex-col gap-5">
                <Field label="Business name" required error={fieldErrors.businessName} helperText="2–100 characters.">
                  <Input
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    maxLength={100}
                    autoComplete="organization"
                    placeholder="e.g. Bright Auto Care"
                  />
                </Field>

                <Field
                  label="Business category"
                  required
                  error={fieldErrors.businessCategory}
                >
                  <Select
                    value={businessCategory}
                    onChange={(e) => setBusinessCategory(e.target.value)}
                  >
                    <option value="">Choose a category…</option>
                    {BUSINESS_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field
                  label="Description"
                  error={fieldErrors.description}
                  helperText="Optional — shown on your future public business page (max 600 characters)."
                >
                  <Textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={600}
                    rows={4}
                    placeholder="Describe what makes your business special…"
                  />
                </Field>

                {mode === "create" ? (
                  <Field
                    label="Web address"
                    required
                    error={fieldErrors.businessSlug}
                    helperText="Letters, numbers and hyphens. This becomes /b/your-address — it cannot be changed later."
                  >
                    <Input
                      value={businessSlug}
                      onChange={(e) => {
                        setSlugEdited(true);
                        setBusinessSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"));
                      }}
                      maxLength={48}
                      className="font-mono"
                      placeholder="bright-auto-care"
                    />
                  </Field>
                ) : null}

                {slugIndicator}

                <div className="grid gap-5 sm:grid-cols-2">
                  <Field
                    label="Contact email"
                    error={fieldErrors.contactEmail}
                    helperText="Optional — shown to customers."
                  >
                    <Input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      autoComplete="email"
                      placeholder="contact@yourbusiness.com"
                    />
                  </Field>
                  <Field
                    label="Contact phone"
                    error={fieldErrors.contactPhone}
                    helperText="Optional — shown to customers."
                  >
                    <Input
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      autoComplete="tel"
                      placeholder="+31 20 123 4567"
                    />
                  </Field>
                </div>

                <Field label="Business address" error={fieldErrors.address} helperText="Optional.">
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    maxLength={200}
                    autoComplete="street-address"
                    placeholder="Street, city, postal code"
                  />
                </Field>

                <Field
                  label="Timezone"
                  required
                  error={fieldErrors.timezone}
                  helperText="Used for scheduling and opening hours. Your browser suggested the value below."
                >
                  <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                    {!TIMEZONES.includes(browserTz) ? (
                      <option value={browserTz}>{browserTz}</option>
                    ) : null}
                    {TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </Select>
                </Field>

                <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                  <Link href="/owner/businesses">
                    <Button variant="outline" disabled={submitting}>
                      Cancel
                    </Button>
                  </Link>
                  <Button type="submit" loading={submitting}>
                    {mode === "create" ? "Create Business" : "Save Changes"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>
        </Stack>
      </PageContainer>
    </main>
  );
}
