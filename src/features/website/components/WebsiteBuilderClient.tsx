"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Loader2,
  Monitor,
  Smartphone,
  Save,
  TriangleAlert,
} from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/layout";
import { MutedText, SectionHeading } from "@/components/ui/typography";
import { Alert } from "@/components/ui/feedback";
import { Field, Input, Textarea, Select, Switch } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/data-display";
import { renderTemplate, themeVars } from "@/features/website/renderTemplate";
import type { WebsiteConfiguration } from "@/types/website";
import type { WebsiteServiceView } from "@/types/services";
import { saveDraft } from "@/lib/website/client-actions";
import { OwnerNav } from "@/features/owner/components/OwnerNav";
import { PublishingPanel } from "@/features/website/components/PublishingPanel";

type SaveState = "saved" | "unsaved" | "saving" | "error";

const TEMPLATE_NAMES: Record<string, string> = {
  "modern-professional": "Modern Professional",
  "elegant-minimal": "Elegant & Minimal",
  "friendly-local": "Friendly & Local",
};

const COLOR_PRESETS = [
  { name: "Navy & Gold", primaryColor: "#202B3C", accentColor: "#F5C542", backgroundColor: "#FFFCF4" },
  { name: "Plum & Rose", primaryColor: "#3C2E42", accentColor: "#C9A7A0", backgroundColor: "#FFFDF9" },
  { name: "Forest & Amber", primaryColor: "#1F4E3D", accentColor: "#E69A45", backgroundColor: "#FFFBF0" },
  { name: "Ocean & Sky", primaryColor: "#1E3A5F", accentColor: "#7FB3D5", backgroundColor: "#F5FAFF" },
];

/**
 * Website builder (Phase 6): left editor panel, top toolbar, live preview.
 * All edits are client-state; nothing persists until the owner clicks
 * "Save Draft" and the server confirms. Unsaved changes are guarded on
 * navigation. The preview uses the SAME template components as the future
 * public site.
 */
export function WebsiteBuilderClient({
  email,
  businessId,
  businessName,
  businessSlug,
  initialConfig,
  initialServices,
}: {
  email: string;
  businessId: string;
  businessName: string;
  businessSlug: string;
  initialConfig: WebsiteConfiguration;
  /** Active services (owner-managed) for the live preview. */
  initialServices?: WebsiteServiceView[];
}) {
  const router = useRouter();
  const [config, setConfig] = useState<WebsiteConfiguration>(initialConfig);
  const savedRef = useRef<WebsiteConfiguration>(initialConfig);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop");
  const [activePanel, setActivePanel] = useState<string>("business");
  const previewServices: WebsiteServiceView[] = useMemo(() => initialServices ?? [], [initialServices]);

  const isDirty = useMemo(() => JSON.stringify(config) !== JSON.stringify(savedRef.current), [config]);

  // Warn before leaving with unsaved changes (internal nav + tab close).
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  function update(patch: (draft: WebsiteConfiguration) => void) {
    setConfig((prev) => {
      const next = structuredClone(prev);
      patch(next);
      return next;
    });
    setSaveState("unsaved");
    setSavedNotice(false);
  }

  const handleSave = useCallback(async () => {
    setSaveState("saving");
    setSaveError(null);
    const result = await saveDraft(businessId, config as unknown as Record<string, unknown>);
    if (result.ok) {
      savedRef.current = config;
      setSaveState("saved");
      setSavedNotice(true);
      router.refresh();
    } else {
      setSaveState("error");
      setSaveError(result.error ?? "Saving failed. Your unsaved changes are preserved.");
    }
  }, [businessId, config, router]);

  const themeStyle = themeVars(config.theme);

  const panels = [
    { id: "publish", label: "Publish" },
    { id: "business", label: "Business information" },
    { id: "hero", label: "Hero section" },
    { id: "about", label: "About section" },
    { id: "services", label: "Services section" },
    { id: "contact", label: "Contact section" },
    { id: "footer", label: "Footer" },
    { id: "theme", label: "Theme" },
  ];

  if (!config.templateId) {
    return (
      <main className="min-h-screen bg-warm-white">
        <OwnerNav email={email} selectedBusinessId={businessId} />
        <EmptyState
          title="No template selected"
          description="Browse the template gallery and select a template to start building your website."
          action={
            <Link href={`/owner/businesses/${businessId}/website/templates`}>
              <Button>Browse templates</Button>
            </Link>
          }
        />
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col bg-warm-white">
      {/* Toolbar */}
      <header className="border-b border-border bg-surface">
        <div className="flex h-14 items-center justify-between gap-3 px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link href={`/owner/businesses/${businessId}`} aria-label="Back to business">
              <IconButton label="Back to business" variant="ghost">
                <ArrowLeft className="h-4 w-4" />
              </IconButton>
            </Link>
            <div className="min-w-0">
              <p className="truncate font-heading text-sm font-bold text-navy">{businessName}</p>
              <p className="truncate text-xs text-muted-foreground">
                Template: {TEMPLATE_NAMES[config.templateId] ?? config.templateId}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`hidden items-center gap-1.5 text-sm sm:flex ${
                saveState === "error" ? "text-danger" : saveState === "unsaved" ? "text-[#8a5a1e]" : "text-success"
              }`}
              aria-live="polite"
            >
              {saveState === "saving" ? (
                <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</>
              ) : saveState === "unsaved" ? (
                <><TriangleAlert className="h-3.5 w-3.5" /> Unsaved changes</>
              ) : saveState === "error" ? (
                <><TriangleAlert className="h-3.5 w-3.5" /> Save failed</>
              ) : (
                <><Check className="h-3.5 w-3.5" /> Draft saved</>
              )}
            </span>

            <div className="flex rounded-button border border-border">
              <IconButton
                label="Desktop preview"
                variant={previewMode === "desktop" ? "outline" : "ghost"}
                onClick={() => setPreviewMode("desktop")}
                className="h-9 w-9 border-0"
              >
                <Monitor className="h-4 w-4" />
              </IconButton>
              <IconButton
                label="Mobile preview"
                variant={previewMode === "mobile" ? "outline" : "ghost"}
                onClick={() => setPreviewMode("mobile")}
                className="h-9 w-9 border-0"
              >
                <Smartphone className="h-4 w-4" />
              </IconButton>
            </div>

            <Button size="sm" loading={saveState === "saving"} disabled={!isDirty} onClick={handleSave}>
              <Save aria-hidden="true" className="h-4 w-4" />
              Save Draft
            </Button>
          </div>
        </div>
      </header>

      <div className="flex flex-1 flex-col lg:flex-row">
        {/* Editor panel */}
        <aside className="w-full shrink-0 border-b border-border bg-surface lg:w-96 lg:border-b-0 lg:border-r">
          <div className="flex gap-1 overflow-x-auto border-b border-border p-2">
            {panels.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setActivePanel(p.id)}
                aria-pressed={activePanel === p.id}
                className={`shrink-0 rounded-button px-3 py-1.5 text-sm font-medium transition-colors ${
                  activePanel === p.id ? "bg-navy text-warm-white" : "text-muted-foreground hover:bg-surface-muted"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="max-h-[calc(100vh-8rem)] overflow-y-auto p-4">
            {activePanel === "publish" ? (
              <PublishingPanel businessId={businessId} businessSlug={businessSlug} isDirty={isDirty} />
            ) : null}

            {activePanel === "business" ? (
              <EditorSection title="Business information" hint="Initialised from your Phase 5 business profile. The business name here is website content — the profile name is managed on the business page.">
                <Field label="Displayed business name" required>
                  <Input value={config.businessInfo.name} maxLength={100} onChange={(e) => update(d => { d.businessInfo.name = e.target.value; })} />
                </Field>
                <Field label="Short description">
                  <Textarea value={config.businessInfo.description} maxLength={600} onChange={(e) => update(d => { d.businessInfo.description = e.target.value; })} />
                </Field>
                <Field label="Contact email" helperText="Shown in the contact section and footer.">
                  <Input type="email" value={config.businessInfo.contactEmail ?? ""} onChange={(e) => update(d => { d.businessInfo.contactEmail = e.target.value || null; })} />
                </Field>
                <Field label="Contact phone">
                  <Input type="tel" value={config.businessInfo.contactPhone ?? ""} onChange={(e) => update(d => { d.businessInfo.contactPhone = e.target.value || null; })} />
                </Field>
                <Field label="Address">
                  <Input value={config.businessInfo.address ?? ""} maxLength={200} onChange={(e) => update(d => { d.businessInfo.address = e.target.value || null; })} />
                </Field>
                <Field label="Logo" helperText="Logo upload arrives with Firebase Storage integration — a clean initial monogram is shown meanwhile.">
                  <Input disabled placeholder="Logo upload coming with Storage integration" />
                </Field>
              </EditorSection>
            ) : null}

            {activePanel === "hero" ? (
              <EditorSection title="Hero section">
                <Field label="Main heading" required>
                  <Input value={config.heroSection.heading} maxLength={120} onChange={(e) => update(d => { d.heroSection.heading = e.target.value; })} />
                </Field>
                <Field label="Supporting description">
                  <Textarea value={config.heroSection.description} maxLength={400} onChange={(e) => update(d => { d.heroSection.description = e.target.value; })} />
                </Field>
                <Field label="Call-to-action text">
                  <Input value={config.heroSection.ctaText} maxLength={40} onChange={(e) => update(d => { d.heroSection.ctaText = e.target.value; })} />
                </Field>
                <SwitchControl
                  label="Show call-to-action button"
                  checked={config.heroSection.ctaVisible}
                  onChange={(v) => update(d => { d.heroSection.ctaVisible = v; })}
                />
              </EditorSection>
            ) : null}

            {activePanel === "about" ? (
              <EditorSection title="About section">
                <SwitchControl
                  label="Show about section"
                  checked={config.aboutSection.visible}
                  onChange={(v) => update(d => { d.aboutSection.visible = v; })}
                />
                <Field label="Section title" required>
                  <Input value={config.aboutSection.title} maxLength={80} onChange={(e) => update(d => { d.aboutSection.title = e.target.value; })} />
                </Field>
                <Field label="Introduction" helperText="Plain text only — formatting characters are removed on save.">
                  <Textarea value={config.aboutSection.body} maxLength={1500} onChange={(e) => update(d => { d.aboutSection.body = e.target.value; })} />
                </Field>
              </EditorSection>
            ) : null}

            {activePanel === "services" ? (
              <>
                <EditorSection
                  title="Services section"
                  hint="Active services from the Services manager appear here. Manage services and their request forms on the Services page."
                >
                  <SwitchControl
                    label="Show services section"
                    checked={config.servicesSection.visible}
                    onChange={(v) => update(d => { d.servicesSection.visible = v; })}
                  />
                  <Field label="Section heading" required>
                    <Input value={config.servicesSection.heading} maxLength={80} onChange={(e) => update(d => { d.servicesSection.heading = e.target.value; })} />
                  </Field>
                  <Field label="Introductory description">
                    <Textarea value={config.servicesSection.intro} maxLength={400} onChange={(e) => update(d => { d.servicesSection.intro = e.target.value; })} />
                  </Field>
                </EditorSection>
                <EditorSection title="Service management">
                  <p className="text-sm text-muted-foreground">
                    {previewServices.length > 0
                      ? `${previewServices.length} active service${previewServices.length === 1 ? "" : "s"} will be published.`
                      : "No active services yet."}
                  </p>
                  <Link href={`/owner/businesses/${businessId}/services`}>
                    <Button variant="outline" size="sm">Manage services</Button>
                  </Link>
                </EditorSection>
              </>
            ) : null}

            {activePanel === "contact" ? (
              <EditorSection title="Contact section">
                <SwitchControl
                  label="Show contact section"
                  checked={config.contactSection.visible}
                  onChange={(v) => update(d => { d.contactSection.visible = v; })}
                />
                <Field label="Section heading" required>
                  <Input value={config.contactSection.heading} maxLength={80} onChange={(e) => update(d => { d.contactSection.heading = e.target.value; })} />
                </Field>
                <Field label="Description">
                  <Textarea value={config.contactSection.description} maxLength={400} onChange={(e) => update(d => { d.contactSection.description = e.target.value; })} />
                </Field>
                <SwitchControl label="Show email" checked={config.contactSection.showEmail} onChange={(v) => update(d => { d.contactSection.showEmail = v; })} />
                <SwitchControl label="Show phone" checked={config.contactSection.showPhone} onChange={(v) => update(d => { d.contactSection.showPhone = v; })} />
                <SwitchControl label="Show address" checked={config.contactSection.showAddress} onChange={(v) => update(d => { d.contactSection.showAddress = v; })} />
              </EditorSection>
            ) : null}

            {activePanel === "footer" ? (
              <EditorSection title="Footer">
                <Field label="Footer description">
                  <Textarea value={config.footerSection.description} maxLength={300} onChange={(e) => update(d => { d.footerSection.description = e.target.value; })} />
                </Field>
                <div className="flex flex-col gap-3">
                  <SectionHeading as="h4">Social links</SectionHeading>
                  {config.footerSection.socialLinks.map((link, i) => (
                    <div key={i} className="flex items-end gap-2">
                      <Field label="Label" className="w-28">
                        <Input value={link.label} maxLength={40} onChange={(e) => update(d => { d.footerSection.socialLinks[i].label = e.target.value; })} />
                      </Field>
                      <Field label="URL" className="flex-1">
                        <Input value={link.url} placeholder="https://instagram.com/yourbusiness" onChange={(e) => update(d => { d.footerSection.socialLinks[i].url = e.target.value; })} />
                      </Field>
                      <Button variant="outline" size="sm" onClick={() => update(d => { d.footerSection.socialLinks.splice(i, 1); })}>Remove</Button>
                    </div>
                  ))}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={config.footerSection.socialLinks.length >= 6}
                    onClick={() => update(d => { d.footerSection.socialLinks.push({ label: "Instagram", url: "https://" }); })}
                  >
                    Add social link
                  </Button>
                  <MutedText size="sm">URLs are validated on save — must start with https:// or http://</MutedText>
                </div>
              </EditorSection>
            ) : null}

            {activePanel === "theme" ? (
              <EditorSection title="Theme" hint="Personalise within the template's design. Contrast is validated server-side.">
                <div>
                  <SectionHeading as="h4" className="mb-2">Preset combinations</SectionHeading>
                  <div className="grid grid-cols-2 gap-2">
                    {COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => update(d => { d.theme.primaryColor = preset.primaryColor; d.theme.accentColor = preset.accentColor; d.theme.backgroundColor = preset.backgroundColor; })}
                        className="flex items-center gap-2 rounded-button border border-border p-2 text-left text-sm transition-colors hover:bg-surface-muted"
                      >
                        <span className="flex gap-1" aria-hidden="true">
                          <span className="h-5 w-5 rounded-full border" style={{ background: preset.primaryColor }} />
                          <span className="h-5 w-5 rounded-full border" style={{ background: preset.accentColor }} />
                        </span>
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>
                <ColorField label="Primary colour" value={config.theme.primaryColor} onChange={(v) => update(d => { d.theme.primaryColor = v; })} />
                <ColorField label="Accent colour" value={config.theme.accentColor} onChange={(v) => update(d => { d.theme.accentColor = v; })} />
                <ColorField label="Background colour" value={config.theme.backgroundColor} onChange={(v) => update(d => { d.theme.backgroundColor = v; })} />
                <Field label="Font pairing">
                  <Select value={config.theme.fontPairing} onChange={(e) => update(d => { d.theme.fontPairing = e.target.value as WebsiteConfiguration["theme"]["fontPairing"]; })}>
                    <option value="jakarta-inter">Plus Jakarta Sans + Inter (modern)</option>
                    <option value="georgia-inter">Georgia + Inter (classic)</option>
                    <option value="system-inter">System UI + Inter (neutral)</option>
                  </Select>
                </Field>
                <Field label="Button shape">
                  <Select value={config.theme.buttonStyle} onChange={(e) => update(d => { d.theme.buttonStyle = e.target.value as WebsiteConfiguration["theme"]["buttonStyle"]; })}>
                    <option value="rounded">Rounded (pill)</option>
                    <option value="soft">Soft corners</option>
                    <option value="square">Square</option>
                  </Select>
                </Field>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => update(d => { d.theme = { primaryColor: "#202B3C", accentColor: "#F5C542", backgroundColor: "#FFFCF4", fontPairing: "jakarta-inter", buttonStyle: "rounded" }; })}
                >
                  Reset to template default
                </Button>
              </EditorSection>
            ) : null}
          </div>
        </aside>

        {/* Live preview */}
        <section className="flex-1 bg-surface-muted p-4 lg:p-6" aria-label="Live website preview">
          {savedNotice ? (
            <div className="mb-4">
              <Alert variant="success" title="Draft saved">Your website configuration is saved.</Alert>
            </div>
          ) : null}
          {saveError ? (
            <div className="mb-4">
              <Alert variant="error" title="Save failed">
                {saveError}{" "}
                <button type="button" onClick={handleSave} className="font-semibold underline">Retry</button>
              </Alert>
            </div>
          ) : null}
          <div
            className={`mx-auto overflow-hidden rounded-card border border-border bg-white shadow-sm transition-[max-width] duration-[220ms] ${
              previewMode === "mobile" ? "max-w-[390px]" : "max-w-full"
            }`}
          >
            <div style={themeStyle}>
              <PreviewFrame config={config} services={previewServices} />
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-muted-foreground">
            {previewMode === "mobile" ? "Mobile preview (390px)" : "Desktop preview"} — the preview shows active services; publish from the Publish tab to make them public.
          </p>
        </section>
      </div>
    </main>
  );
}

/** Isolated scrollable preview container. */
function PreviewFrame({ config, services }: { config: WebsiteConfiguration; services: WebsiteServiceView[] }) {
  return (
    <div className="h-[calc(100vh-11rem)] min-h-[480px] overflow-y-auto">
      {renderTemplate(config, services)}
    </div>
  );
}

function EditorSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div>
          <SectionHeading as="h4">{title}</SectionHeading>
          {hint ? <MutedText size="sm" className="mt-1">{hint}</MutedText> : null}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

function SwitchControl({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Field label={label} error={error ?? undefined}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000"}
          onChange={(e) => { setError(null); onChange(e.target.value); }}
          aria-label={`${label} colour picker`}
          className="h-10 w-12 cursor-pointer rounded-button border border-border bg-surface p-1"
        />
        <Input
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            onChange(v);
            setError(/^#[0-9a-fA-F]{6}$/.test(v) ? null : "Use a #rrggbb colour.");
          }}
          className="font-mono"
          maxLength={7}
        />
      </div>
    </Field>
  );
}
