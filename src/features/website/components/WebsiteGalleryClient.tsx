"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Eye, LayoutTemplate, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, Card, CardContent, Stack } from "@/components/ui/layout";
import { PageHeading, SectionHeading, MutedText } from "@/components/ui/typography";
import { Badge, Alert, Modal } from "@/components/ui/feedback";
import { Skeleton, EmptyState } from "@/components/ui/data-display";
import {
  fetchTemplates,
  fetchWebsiteConfig,
  selectTemplate,
  type WebsiteTemplateMeta,
} from "@/lib/website/client-actions";
import { OwnerNav } from "@/features/owner/components/OwnerNav";
import { renderTemplate, themeVars } from "@/features/website/renderTemplate";
import type { WebsiteConfiguration } from "@/types/website";

function TemplateThumb({ template }: { template: WebsiteTemplateMeta }) {
  // Representative mini-mockup, distinct per template identity.
  const layouts: Record<string, React.ReactNode> = {
    "modern-professional": (
      <div className="flex h-full flex-col gap-1.5 bg-[#FFFCF4] p-3">
        <div className="flex items-center justify-between">
          <div className="h-2 w-14 rounded bg-[#202B3C]" />
          <div className="h-3 w-10 rounded bg-[#F5C542]" />
        </div>
        <div className="grid flex-1 grid-cols-2 gap-1.5">
          <div className="flex flex-col justify-center gap-1">
            <div className="h-2 w-full rounded bg-[#202B3C]/80" />
            <div className="h-1.5 w-4/5 rounded bg-[#202B3C]/40" />
            <div className="h-1.5 w-3/5 rounded bg-[#202B3C]/40" />
          </div>
          <div className="rounded bg-[#202B3C]/15" />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((i) => <div key={i} className="h-6 rounded border border-black/10 bg-white" />)}
        </div>
      </div>
    ),
    "elegant-minimal": (
      <div className="flex h-full flex-col bg-[#FFFDF9]">
        <div className="flex flex-col items-center gap-1 py-2">
          <div className="h-2 w-16 rounded bg-[#3C2E42]/70" />
          <div className="h-1 w-10 rounded bg-[#C9A7A0]" />
        </div>
        <div className="relative flex-1 bg-gradient-to-t from-[#3C2E42]/50 to-transparent p-2">
          <div className="absolute bottom-2 left-2 flex flex-col gap-1">
            <div className="h-1.5 w-24 rounded bg-white/90" />
            <div className="h-1 w-16 rounded bg-white/70" />
          </div>
        </div>
        <div className="px-3 py-2">
          <div className="h-1.5 w-3/4 rounded bg-[#3C2E42]/30" />
        </div>
      </div>
    ),
    "friendly-local": (
      <div className="flex h-full flex-col bg-[#FFFBF0] p-3">
        <div className="flex items-center justify-between rounded bg-[#1F4E3D] p-1.5">
          <div className="h-1.5 w-12 rounded bg-white/90" />
          <div className="h-3 w-8 rounded bg-[#E69A45]" />
        </div>
        <div className="mt-2 flex flex-col items-center gap-1">
          <div className="h-1.5 w-3/4 rounded bg-[#1F4E3D]/80" />
          <div className="h-1.5 w-1/2 rounded bg-[#1F4E3D]/50" />
        </div>
        <div className="mt-2 flex-1 rounded-lg border-2 border-[#E69A45]/50 bg-white" />
        <div className="mt-1.5 flex justify-center gap-1">
          {[0, 1, 2].map((i) => <div key={i} className="h-1.5 w-10 rounded bg-[#1F4E3D]/30" />)}
        </div>
      </div>
    ),
  };
  return (
    <div className="h-44 overflow-hidden rounded-t-card border-b border-border" aria-hidden="true">
      {layouts[template.id] ?? <div className="h-full bg-surface-muted" />}
    </div>
  );
}

/**
 * Template gallery (Phase 6): browse, preview and select a website template
 * for ONE business. Selection persists server-side against that business.
 */
export function WebsiteGalleryClient({
  email,
  businessId,
  businessName,
  currentTemplateId,
  hasConfig,
}: {
  email: string;
  businessId: string;
  businessName: string;
  currentTemplateId: string | null;
  hasConfig: boolean;
}) {
  const router = useRouter();
  const [templates, setTemplates] = useState<WebsiteTemplateMeta[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<WebsiteTemplateMeta | null>(null);
  const [switchTarget, setSwitchTarget] = useState<WebsiteTemplateMeta | null>(null);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  useEffect(() => {
    fetchTemplates().then((result) => {
      if (result.ok) setTemplates(result.templates);
      else setLoadError(result.error ?? "Could not load templates.");
    });
  }, []);

  async function confirmSelect() {
    if (!switchTarget) return;
    setSwitching(true);
    setSwitchError(null);
    const result = await selectTemplate(businessId, switchTarget.id);
    setSwitching(false);
    if (result.ok) {
      setSwitchTarget(null);
      router.push(`/owner/businesses/${businessId}/website`);
      router.refresh();
    } else {
      setSwitchError(result.error ?? "Template selection failed.");
    }
  }

  return (
    <main className="min-h-screen bg-warm-white">
      <OwnerNav email={email} selectedBusinessId={businessId} />
      <PageContainer width="wide" className="py-10">
        <Stack gap={6}>
          <div className="flex items-center gap-3">
            <Link href={`/owner/businesses/${businessId}`} aria-label="Back to business">
              <Button variant="outline" size="sm">
                <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                Back
              </Button>
            </Link>
            <div>
              <PageHeading as="h2">Choose a website template</PageHeading>
              <MutedText>Website template for {businessName}</MutedText>
            </div>
          </div>

          {hasConfig && currentTemplateId ? (
            <Alert variant="info" title="A template is already selected">
              Previewing or selecting a different template will not overwrite your saved content — your
              text and settings are kept and only the layout changes. Some adjustments may be needed to
              suit the new layout.
            </Alert>
          ) : null}

          {loadError ? (
            <EmptyState
              title="Could not load templates"
              description={loadError}
              action={<Button variant="outline" onClick={() => router.refresh()}>Try again</Button>}
            />
          ) : null}

          {!templates && !loadError ? (
            <div className="grid gap-6 md:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Card key={i}>
                  <Skeleton className="h-44 w-full rounded-b-none" />
                  <CardContent className="flex flex-col gap-2">
                    <Skeleton className="h-5 w-1/2" />
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-9 w-28 rounded-button" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : null}

          {templates ? (
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
              {templates.map((template) => {
                const selected = currentTemplateId === template.id;
                return (
                  <Card
                    key={template.id}
                    className={`flex flex-col overflow-hidden transition-[box-shadow,transform] duration-[220ms] hover:shadow-[0_8px_24px_rgba(32,43,60,0.10)] ${
                      selected ? "ring-2 ring-[var(--color-primary)]" : ""
                    }`}
                  >
                    <TemplateThumb template={template} />
                    <CardContent className="flex flex-1 flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <SectionHeading as="h4">{template.name}</SectionHeading>
                        {selected ? (
                          <Badge variant="success">
                            <Check aria-hidden="true" className="h-3 w-3" />
                            Selected
                          </Badge>
                        ) : null}
                      </div>
                      <MutedText size="sm" className="flex-1">{template.description}</MutedText>
                      <div className="flex flex-wrap gap-1.5">
                        {template.categories.slice(0, 3).map((c) => (
                          <span key={c} className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                            {c}
                          </span>
                        ))}
                      </div>
                      <div className="mt-auto flex gap-2 pt-1">
                        <Button variant="outline" size="sm" onClick={() => setPreviewTemplate(template)}>
                          <Eye aria-hidden="true" className="h-4 w-4" />
                          Preview
                        </Button>
                        {!selected ? (
                          <Button
                            size="sm"
                            onClick={() => {
                              setSwitchError(null);
                              setSwitchTarget(template);
                            }}
                          >
                            <LayoutTemplate aria-hidden="true" className="h-4 w-4" />
                            {hasConfig ? "Switch to this" : "Select template"}
                          </Button>
                        ) : (
                          <Link href={`/owner/businesses/${businessId}/website`} className="flex-1">
                            <Button size="sm" className="w-full">Open builder</Button>
                          </Link>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : null}

          {/* Template preview modal — renders the real template at reduced scale */}
          <Modal
            open={previewTemplate !== null}
            onClose={() => setPreviewTemplate(null)}
            title={`${previewTemplate?.name ?? ""} — template preview`}
            size="lg"
            footer={
              <>
                <Button variant="outline" onClick={() => setPreviewTemplate(null)}>Close</Button>
                <Button
                  onClick={() => {
                    const t = previewTemplate;
                    setPreviewTemplate(null);
                    if (t && currentTemplateId !== t.id) {
                      setSwitchError(null);
                      setSwitchTarget(t);
                    }
                  }}
                >
                  Use this template
                </Button>
              </>
            }
          >
            <div className="max-h-[55vh] overflow-auto rounded-card border border-border bg-white">
              {previewTemplate ? <GalleryPreview businessId={businessId} templateId={previewTemplate.id} /> : null}
            </div>
          </Modal>

          {/* Switch confirmation — warns about layout impact, never overwrites content */}
          <Modal
            open={switchTarget !== null}
            onClose={() => { if (!switching) setSwitchTarget(null); }}
            title={`Switch to ${switchTarget?.name ?? ""}?`}
            footer={
              <>
                <Button variant="outline" onClick={() => setSwitchTarget(null)} disabled={switching}>Cancel</Button>
                <Button loading={switching} onClick={confirmSelect}>Switch template</Button>
              </>
            }
          >
            <div className="flex flex-col gap-3">
              <p>
                {hasConfig
                  ? "Your saved content (text, sections and theme) will be preserved. Only the layout and presentation change — some content may need adjusting to suit the new design."
                  : "A website configuration will be created for this business with content prefilled from your business profile."}
              </p>
              {switchError ? <Alert variant="error" title="Switch failed">{switchError}</Alert> : null}
            </div>
          </Modal>
        </Stack>
      </PageContainer>
    </main>
  );
}

/** Loads the business's real configuration rendered with a candidate template. */
function GalleryPreview({ businessId, templateId }: { businessId: string; templateId: string }) {
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetchWebsiteConfig(businessId).then((r) => {
      if (r.ok && r.configuration) setConfig(r.configuration);
      else setFailed(true);
    });
  }, [businessId]);

  if (failed) {
    return <div className="p-8 text-center text-sm text-muted-foreground">Preview unavailable.</div>;
  }
  if (!config) {
    return (
      <div className="flex h-64 items-center justify-center" aria-live="polite">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  return <ScaledTemplatePreview config={{ ...config, templateId } as never} />;
}

function ScaledTemplatePreview({ config }: { config: WebsiteConfiguration }) {
  return (
    <div style={themeVars(config.theme)} className="origin-top scale-[0.55]">
      <div className="pointer-events-none w-[182%]">{renderTemplate(config)}</div>
    </div>
  );
}
