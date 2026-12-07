"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Calculator, FileSpreadsheet, Plus, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/layout";
import { MutedText, SectionHeading } from "@/components/ui/typography";
import { Alert, Badge, Modal, ConfirmDialog } from "@/components/ui/feedback";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/data-display";
import { formatMoney, type CalculationResult } from "@/lib/pricing/calculate";
import { generateCsvTemplate } from "@/lib/pricing/csv";
import {
  fetchServicePricing,
  savePricing,
  previewPrice,
  previewCsv,
  importCsv,
  type ServicePricingView,
} from "@/lib/pricing/client-actions";
import type {
  PricingConfig,
  PricingMode,
  PricingCondition,
  CurrencyCode,
} from "@/types/pricing";
import { SUPPORTED_CURRENCIES, OPERATORS_BY_FIELD_TYPE } from "@/types/pricing";
import type { ServiceRecord } from "@/types/services";

/**
 * Pricing management page (Phase 9): mode selection (fixed / starting /
 * dynamic / quote), dynamic rule builder, CSV import with preview, and a
 * pricing simulation using the SAVED configuration. All totals are
 * computed server-side — this UI never fabricates a price.
 */

type Props = {
  businessId: string;
  service: ServiceRecord;
  initialPricing: ServicePricingView;
};

const MODE_LABELS: Record<PricingMode, string> = {
  fixed: "Fixed price",
  starting: "Starting price",
  dynamic: "Dynamic pricing (rules)",
  quote: "Quote-based",
};

const MODE_DESCRIPTIONS: Record<PricingMode, string> = {
  fixed: "One exact price, e.g. RM100.",
  starting: "A minimum price, shown as “From RM80”.",
  dynamic: "The price is calculated from the request form answers using your rules.",
  quote: "No automatic price — customers are asked to request a quote.",
};

/* ── Draft state helpers ─────────────────────────────────────────── */

interface DraftRule {
  ruleId?: string;
  name: string;
  active: boolean;
  conditions: PricingCondition[];
  amount: string; // decimal text; converted on save
}

interface DraftQuantity {
  name: string;
  active: boolean;
  mode: "per_unit" | "total";
  tiers: { minQuantity: string; amount: string }[];
}

interface DraftPricing {
  mode: PricingMode;
  currency: CurrencyCode;
  fixedAmount: string;
  baseRules: DraftRule[];
  charges: DraftRule[];
  quantity: DraftQuantity | null;
}

function fromConfig(config: PricingConfig | null): DraftPricing {
  return {
    mode: config?.mode ?? "quote",
    currency: config?.currency ?? "MYR",
    fixedAmount: config?.fixedAmount !== undefined ? String(config.fixedAmount / 10 ** (SUPPORTED_CURRENCIES[config.currency ?? "MYR"].decimalDigits)) : "",
    baseRules: (config?.baseRules ?? []).map((r) => ({
      ruleId: r.ruleId,
      name: r.name,
      active: r.active,
      conditions: r.conditions.map((c) => ({ ...c })),
      amount: String(r.amount / 10 ** (SUPPORTED_CURRENCIES[config?.currency ?? "MYR"].decimalDigits)),
    })),
    charges: (config?.charges ?? []).map((r) => ({
      ruleId: r.ruleId,
      name: r.name,
      active: r.active,
      conditions: r.conditions.map((c) => ({ ...c })),
      amount: String(r.amount / 10 ** (SUPPORTED_CURRENCIES[config?.currency ?? "MYR"].decimalDigits)),
    })),
    quantity: config?.quantity
      ? {
          name: config.quantity.name,
          active: config.quantity.active,
          mode: config.quantity.mode,
          tiers: config.quantity.tiers.map((t) => ({
            minQuantity: String(t.minQuantity),
            amount: String(t.amount / 10 ** (SUPPORTED_CURRENCIES[config?.currency ?? "MYR"].decimalDigits)),
          })),
        }
      : null,
  };
}

function operatorLabel(operator: PricingCondition["operator"]): string {
  const labels: Record<PricingCondition["operator"], string> = {
    equals: "equals",
    not_equals: "does not equal",
    contains: "contains",
    not_contains: "does not contain",
    gt: "is greater than",
    lt: "is less than",
    between: "is between",
    before: "is before",
    on: "is on",
    after: "is after",
    is_answered: "is answered",
    is_not_answered: "is not answered",
  };
  return labels[operator];
}

function conditionSummary(condition: PricingCondition, fields: ServiceRecord["formFields"]): string {
  const field = fields.find((f) => f.fieldId === condition.fieldId);
  const label = field?.label ?? "(unknown field)";
  const value = condition.operator === "between"
    ? `${condition.value} and ${condition.value2}`
    : (condition.value ?? "");
  return `${label} ${operatorLabel(condition.operator)}${value ? ` ${value}` : ""}`;
}

export function PricingManagerClient({ businessId, service, initialPricing }: Props) {
  const [pricing, setPricing] = useState<ServicePricingView>(initialPricing);
  const [draft, setDraft] = useState<DraftPricing>(() => fromConfig(initialPricing.config));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  /* Simulation state. */
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [simQuantity, setSimQuantity] = useState<string>("1");
  const [calculation, setCalculation] = useState<CalculationResult | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);

  /* CSV state. */
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [csvPreview, setCsvPreview] = useState<{ summary: { totalRows: number; baseRules: number; charges: number; quantityTiers: number; currency: string }; config: PricingConfig } | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvRowErrors, setCsvRowErrors] = useState<{ row: number; column: string; message: string }[] | null>(null);
  const [csvWorking, setCsvWorking] = useState(false);
  const [confirmImport, setConfirmImport] = useState(false);

  function update(patch: (d: DraftPricing) => void) {
    setDraft((prev) => {
      const next = { ...prev, baseRules: [...prev.baseRules], charges: [...prev.charges] };
      patch(next);
      return next;
    });
    setDirty(true);
    setSavedNotice(false);
  }

  const decimals = SUPPORTED_CURRENCIES[draft.currency]?.decimalDigits ?? 2;

  const save = useCallback(async () => {
    setSaving(true);
    setActionError(null);
    const factor = 10 ** decimals;
    const config: Record<string, unknown> = {
      mode: draft.mode,
      currency: draft.currency,
    };
    if (draft.mode === "fixed" || draft.mode === "starting") {
      const amount = Number(draft.fixedAmount);
      if (!Number.isFinite(amount) || amount < 0) {
        setSaving(false);
        setActionError("Enter a valid price.");
        return;
      }
      config.fixedAmount = Math.round(amount * factor);
    }
    if (draft.mode === "dynamic") {
      config.baseRules = draft.baseRules.map((r) => ({
        ruleId: r.ruleId,
        name: r.name,
        active: r.active,
        conditions: r.conditions,
        amount: Math.round(Number(r.amount) * factor),
      }));
      config.charges = draft.charges.map((r) => ({
        ruleId: r.ruleId,
        name: r.name,
        active: r.active,
        conditions: r.conditions,
        amount: Math.round(Number(r.amount) * factor),
      }));
      if (draft.quantity) {
        config.quantity = {
          name: draft.quantity.name,
          active: draft.quantity.active,
          mode: draft.quantity.mode,
          tiers: draft.quantity.tiers.map((t) => ({
            minQuantity: Number(t.minQuantity),
            amount: Math.round(Number(t.amount) * factor),
          })),
        };
      }
    }
    const result = await savePricing(businessId, service.serviceId, config as unknown as PricingConfig);
    setSaving(false);
    if (result.ok) {
      setDirty(false);
      setSavedNotice(true);
      setPricing((prev) => ({ ...prev, config: result.config ?? (prev.config ?? null), versionNumber: result.versionNumber ?? prev.versionNumber }));
      setCalculation(null);
    } else {
      setActionError(result.error ?? "Saving failed. Your changes are preserved.");
    }
  }, [businessId, service.serviceId, draft, decimals]);

  async function runSimulation() {
    setCalculating(true);
    setCalcError(null);
    setCalculation(null);
    const typedAnswers: Record<string, string | number | string[]> = {};
    for (const field of service.formFields) {
      const value = answers[field.fieldId];
      if (value === undefined || value === "") continue;
      typedAnswers[field.fieldId] = field.type === "number" ? Number(value) : value;
    }
    const qty = draft.quantity?.active ? Number(simQuantity) : undefined;
    const result = await previewPrice(businessId, service.serviceId, typedAnswers, qty);
    setCalculating(false);
    if (result.ok && result.calculation) {
      setCalculation(result.calculation);
    } else {
      setCalcError(result.error ?? "The price could not be calculated.");
    }
  }

  function downloadTemplate() {
    const template = generateCsvTemplate(
      service.formFields.map((f) => ({ fieldId: f.fieldId, label: f.label }))
    );
    const blob = new Blob([template], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${service.name.replace(/\W+/g, "-").toLowerCase()}-pricing-template.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handlePreviewCsv() {
    setCsvWorking(true);
    setCsvError(null);
    setCsvRowErrors(null);
    setCsvPreview(null);
    const result = await previewCsv(businessId, service.serviceId, csvText);
    setCsvWorking(false);
    if (result.ok && result.preview) {
      setCsvPreview(result.preview);
    } else {
      setCsvError(result.error ?? "The file could not be validated.");
      setCsvRowErrors(result.details ?? null);
    }
  }

  async function handleImportCsv() {
    setConfirmImport(false);
    setCsvWorking(true);
    const result = await importCsv(businessId, service.serviceId, csvText);
    setCsvWorking(false);
    if (result.ok) {
      setCsvModalOpen(false);
      setCsvText("");
      setCsvPreview(null);
      // Reload active pricing and reflect it in the editor.
      const fresh = await fetchServicePricing(businessId, service.serviceId);
      if (fresh.ok && fresh.pricing) {
        setPricing(fresh.pricing);
        setDraft(fromConfig(fresh.pricing.config));
        setDirty(false);
      }
      setSavedNotice(true);
    } else {
      setCsvError(result.error ?? "The import failed. Nothing was changed.");
      setCsvRowErrors(result.details ?? null);
    }
  }

  const simulatedQuantity = draft.quantity?.active;

  return (
    <main className="min-h-screen bg-warm-white">
      {/* Toolbar */}
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl h-14 items-center justify-between gap-3 px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link href={`/owner/businesses/${businessId}/services`} aria-label="Back to services">
              <IconButton label="Back to services" variant="ghost">
                <ArrowLeft className="h-4 w-4" />
              </IconButton>
            </Link>
            <div className="min-w-0">
              <p className="truncate font-heading text-sm font-bold text-navy">{service.name} — Pricing</p>
              <p className="truncate text-xs text-muted-foreground">
                {pricing.config
                  ? `Version ${pricing.versionNumber ?? "—"} · ${pricing.versionCount} saved version${pricing.versionCount === 1 ? "" : "s"}`
                  : "No pricing configured yet"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={downloadTemplate}>
              <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />
              CSV template
            </Button>
            <Button variant="outline" size="sm" onClick={() => { setActionError(null); setCsvModalOpen(true); }}>
              Import CSV
            </Button>
            <Button size="sm" loading={saving} disabled={!dirty} onClick={save}>
              Save pricing
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 lg:px-6">
        {actionError ? <Alert variant="error" title="Action failed">{actionError}</Alert> : null}
        {savedNotice ? <Alert variant="success" title="Pricing saved">A new immutable pricing version was created; the previous one is preserved.</Alert> : null}

        {/* Mode + currency */}
        <Card>
          <CardContent className="flex flex-col gap-4">
            <div>
              <SectionHeading as="h3">Pricing mode</SectionHeading>
              <MutedText size="sm">Switching modes never deletes previous versions — every save creates a new one.</MutedText>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(MODE_LABELS) as PricingMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => update((d) => { d.mode = mode; })}
                  aria-pressed={draft.mode === mode}
                  className={`rounded-card border p-3 text-left transition-colors ${
                    draft.mode === mode ? "border-navy bg-primary-soft" : "border-border hover:bg-surface-muted"
                  }`}
                >
                  <span className="block text-sm font-medium">{MODE_LABELS[mode]}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{MODE_DESCRIPTIONS[mode]}</span>
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Currency" helperText="Shown on your website; no conversion is performed.">
                <Select value={draft.currency} onChange={(e) => update((d) => { d.currency = e.target.value as CurrencyCode; })}>
                  {Object.entries(SUPPORTED_CURRENCIES).map(([code, info]) => (
                    <option key={code} value={code}>{code} — {info.label} ({info.symbol})</option>
                  ))}
                </Select>
              </Field>
              {draft.mode === "fixed" || draft.mode === "starting" ? (
                <Field label={draft.mode === "starting" ? "Starting price" : "Price"} required>
                  <Input
                    type="number"
                    min={0}
                    step={10 ** -decimals}
                    value={draft.fixedAmount}
                    onChange={(e) => update((d) => { d.fixedAmount = e.target.value; })}
                    placeholder={draft.mode === "starting" ? "e.g. 80" : "e.g. 100"}
                  />
                </Field>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {draft.mode === "dynamic" ? (
          <DynamicRulesEditor
            draft={draft}
            update={update}
            fields={service.formFields}
            decimals={decimals}
          />
        ) : (
          <Card>
            <CardContent>
              <EmptyState
                title={draft.mode === "quote" ? "Quote-based pricing" : "Simple pricing configured"}
                description={
                  draft.mode === "quote"
                    ? "Customers will see “Request a Quote” on your website. No price is calculated."
                    : "The price above is shown directly on your website."
                }
              />
            </CardContent>
          </Card>
        )}

        {/* Pricing simulation */}
        {pricing.config ? (
          <Card>
            <CardContent className="flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <Calculator aria-hidden="true" className="h-4 w-4 text-primary" />
                <div>
                  <SectionHeading as="h3">Pricing preview (simulation)</SectionHeading>
                  <MutedText size="sm">Test the SAVED pricing with sample answers. Nothing is submitted — this is for you only.</MutedText>
                </div>
              </div>
              {dirty ? (
                <Alert variant="info" title="Unsaved changes">The simulation uses the last saved version. Save to test your current edits.</Alert>
              ) : null}
              {service.formFields.length === 0 ? (
                <MutedText>This service has no request form; dynamic conditions have nothing to evaluate against.</MutedText>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {service.formFields.map((field) => (
                    <Field key={field.fieldId} label={field.label}>
                      {field.type === "select" || field.type === "radio" ? (
                        <Select
                          value={(answers[field.fieldId] as string) ?? ""}
                          onChange={(e) => setAnswers((prev) => ({ ...prev, [field.fieldId]: e.target.value }))}
                        >
                          <option value="">—</option>
                          {(field.options ?? []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                        </Select>
                      ) : field.type === "checkbox" ? (
                        <div className="flex flex-col gap-1">
                          {(field.options ?? []).map((opt) => (
                            <label key={opt} className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={((answers[field.fieldId] as string[]) ?? []).includes(opt)}
                                onChange={(e) => setAnswers((prev) => {
                                  const current = (prev[field.fieldId] as string[]) ?? [];
                                  const next = e.target.checked ? [...current, opt] : current.filter((v) => v !== opt);
                                  return { ...prev, [field.fieldId]: next };
                                })}
                              />
                              {opt}
                            </label>
                          ))}
                        </div>
                      ) : (
                        <Input
                          type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
                          value={(answers[field.fieldId] as string) ?? ""}
                          onChange={(e) => setAnswers((prev) => ({ ...prev, [field.fieldId]: e.target.value }))}
                        />
                      )}
                    </Field>
                  ))}
                  {simulatedQuantity ? (
                    <Field label="Quantity" helperText={`Priced ${draft.quantity?.mode === "per_unit" ? "per unit" : "per band"} by your quantity rule.`}>
                      <Input
                        type="number"
                        min={1}
                        value={simQuantity}
                        onChange={(e) => setSimQuantity(e.target.value)}
                      />
                    </Field>
                  ) : null}
                </div>
              )}
              <div>
                <Button variant="outline" loading={calculating} onClick={runSimulation} disabled={dirty}>
                  Calculate estimated price
                </Button>
              </div>
              {calcError ? <Alert variant="error" title="Calculation failed">{calcError}</Alert> : null}
              {calculation && calculation.ok ? (
                <div className="rounded-card border border-border bg-surface-muted p-4">
                  <div className="flex flex-col gap-1.5 text-sm">
                    {calculation.mode === "quote" ? (
                      <p className="font-medium">This service is quote-based — no automatic price.</p>
                    ) : (
                      <>
                        {calculation.baseAmount !== undefined ? (
                          <div className="flex justify-between"><span>Base price</span><span className="font-mono">{formatMoney(calculation.baseAmount, calculation.currency ?? draft.currency)}</span></div>
                        ) : null}
                        {calculation.quantity ? (
                          <div className="flex justify-between">
                            <span>Quantity ({calculation.quantity.quantity} × tier from {calculation.quantity.tierMinQuantity})</span>
                            <span className="font-mono">{formatMoney(calculation.quantity.lineTotal, calculation.currency ?? draft.currency)}</span>
                          </div>
                        ) : null}
                        {(calculation.appliedCharges ?? []).map((charge) => (
                          <div key={charge.ruleId} className="flex justify-between">
                            <span>{charge.name}</span>
                            <span className="font-mono">+{formatMoney(charge.amount, calculation.currency ?? draft.currency)}</span>
                          </div>
                        ))}
                        <div className="mt-2 flex justify-between border-t border-border pt-2 text-base font-semibold">
                          <span>Estimated total</span>
                          <span className="font-mono">{formatMoney(calculation.total ?? 0, calculation.currency ?? draft.currency)}</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </div>

      {/* CSV import modal */}
      <Modal
        open={csvModalOpen}
        onClose={() => { if (!csvWorking) setCsvModalOpen(false); }}
        title="Import pricing rules from CSV"
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setCsvModalOpen(false)} disabled={csvWorking}>Cancel</Button>
            {!csvPreview ? (
              <Button loading={csvWorking} onClick={handlePreviewCsv} disabled={!csvText.trim()}>Validate file</Button>
            ) : (
              <Button variant="destructive" loading={csvWorking} onClick={() => setConfirmImport(true)}>
                Import and replace
              </Button>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <MutedText size="sm">
            Paste your CSV content below (or choose a file). One row per rule. Columns: rule_type
            (base/charge/quantity), rule_name, field_id, operator, comparison_value, maximum_value,
            price_amount, tier_min_qty, quantity_mode, is_active. Download the template above for
            a filled-in example.
          </MutedText>

          <Field label="CSV file">
            <input
              type="file"
              accept=".csv,text/csv"
              className="text-sm"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 256 * 1024) {
                  setCsvError("The file is too large (max 256 KB).");
                  return;
                }
                setCsvError(null);
                file.text().then(setCsvText);
              }}
            />
          </Field>

          <Field label="CSV content" helperText="Editable — fix issues and re-validate.">
            <Textarea
              value={csvText}
              onChange={(e) => { setCsvText(e.target.value); setCsvPreview(null); setCsvError(null); setCsvRowErrors(null); }}
              rows={8}
              className="font-mono text-xs"
            />
          </Field>

          {csvError ? <Alert variant="error" title="Validation failed">{csvError}</Alert> : null}
          {csvRowErrors && csvRowErrors.length > 0 ? (
            <div className="rounded-card border border-border bg-surface-muted p-3">
              <p className="mb-1 text-sm font-medium">Row errors:</p>
              <ul className="list-inside list-disc text-xs text-danger">
                {csvRowErrors.slice(0, 20).map((err, i) => (
                  <li key={i}>Row {err.row}, column {err.column}: {err.message}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {csvPreview ? (
            <div className="rounded-card border border-border bg-surface-muted p-3">
              <p className="mb-2 text-sm font-medium">Ready to import:</p>
              <ul className="flex flex-wrap gap-2">
                <li><Badge variant="info">{csvPreview.summary.totalRows} rules</Badge></li>
                <li><Badge variant="neutral">{csvPreview.summary.baseRules} base</Badge></li>
                <li><Badge variant="neutral">{csvPreview.summary.charges} charges</Badge></li>
                <li><Badge variant="neutral">{csvPreview.summary.quantityTiers} quantity tiers</Badge></li>
                <li><Badge variant="success">{csvPreview.summary.currency}</Badge></li>
              </ul>
              <p className="mt-2 text-xs text-[#8a5a1e]">
                Importing replaces the ACTIVE pricing with this ruleset (the previous version is preserved).
              </p>
            </div>
          ) : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmImport}
        onClose={() => setConfirmImport(false)}
        onConfirm={handleImportCsv}
        title="Import these pricing rules?"
        description="The active pricing configuration will be replaced. The previous configuration remains available as an earlier version. This cannot be undone without re-importing."
        confirmLabel="Import"
        destructive
      />
    </main>
  );
}

/* ── Dynamic rules editor ────────────────────────────────────────── */

function DynamicRulesEditor({
  draft,
  update,
  fields,
  decimals,
}: {
  draft: DraftPricing;
  update: (patch: (d: DraftPricing) => void) => void;
  fields: ServiceRecord["formFields"];
  decimals: number;
}) {
  return (
    <>
      <RulesSection
        title="Base pricing rules"
        hint="Exactly one matching rule sets the base price. If several match, the calculation reports a configuration error — make the conditions distinct."
        rules={draft.baseRules}
        fields={fields}
        decimals={decimals}
        onChange={(rules) => update((d) => { d.baseRules = rules; })}
      />
      <RulesSection
        title="Additional charges"
        hint="Every matching rule adds its amount to the price. Charges can stack."
        rules={draft.charges}
        fields={fields}
        decimals={decimals}
        onChange={(rules) => update((d) => { d.charges = rules; })}
      />
      <Card>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <SectionHeading as="h3">Quantity pricing</SectionHeading>
              <MutedText size="sm">Optional. Tiers are bands: each covers its quantity up to the next tier.</MutedText>
            </div>
            <Switch
              checked={draft.quantity !== null}
              onCheckedChange={(enabled) => update((d) => {
                d.quantity = enabled
                  ? { name: "Volume pricing", active: true, mode: "per_unit", tiers: [{ minQuantity: "1", amount: "" }] }
                  : null;
              })}
            />
          </div>
          {draft.quantity ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Rule name">
                  <Input value={draft.quantity.name} maxLength={120} onChange={(e) => update((d) => { d.quantity!.name = e.target.value; })} />
                </Field>
                <Field label="Tier meaning">
                  <Select
                    value={draft.quantity.mode}
                    onChange={(e) => update((d) => { d.quantity!.mode = e.target.value as "per_unit" | "total"; })}
                  >
                    <option value="per_unit">Price per unit (quantity × price)</option>
                    <option value="total">Total price for the band</option>
                  </Select>
                </Field>
              </div>
              <div className="flex flex-col gap-2">
                {draft.quantity.tiers.map((tier, index) => (
                  <div key={index} className="flex items-end gap-2">
                    <Field label={index === 0 ? "From quantity" : "From quantity"} className="w-36">
                      <Input
                        type="number"
                        min={1}
                        value={tier.minQuantity}
                        disabled={index === 0}
                        onChange={(e) => update((d) => { d.quantity!.tiers[index].minQuantity = e.target.value; })}
                      />
                    </Field>
                    <Field label="Price" className="flex-1">
                      <Input
                        type="number"
                        min={0}
                        step={10 ** -decimals}
                        value={tier.amount}
                        onChange={(e) => update((d) => { d.quantity!.tiers[index].amount = e.target.value; })}
                      />
                    </Field>
                    <IconButton label="Remove tier" disabled={draft.quantity!.tiers.length <= 1} onClick={() => update((d) => { d.quantity!.tiers.splice(index, 1); })}>
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </div>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => update((d) => {
                    const last = d.quantity!.tiers[d.quantity!.tiers.length - 1];
                    d.quantity!.tiers.push({ minQuantity: String(Number(last?.minQuantity ?? 1) + 5), amount: "" });
                  })}
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  Add tier
                </Button>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}

function RulesSection({
  title,
  hint,
  rules,
  fields,
  decimals,
  onChange,
}: {
  title: string;
  hint: string;
  rules: DraftRule[];
  fields: ServiceRecord["formFields"];
  decimals: number;
  onChange: (rules: DraftRule[]) => void;
}) {
  const [openRule, setOpenRule] = useState<string | number | null>(null);

  function patchRule(index: number, patch: Partial<DraftRule>) {
    onChange(rules.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function ruleKey(rule: DraftRule, index: number): string {
    return rule.ruleId ?? `draft_${index}`;
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <SectionHeading as="h3">{title}</SectionHeading>
            <MutedText size="sm">{hint}</MutedText>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onChange([...rules, { name: "", active: true, conditions: [], amount: "" }])}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            Add rule
          </Button>
        </div>

        {rules.length === 0 ? (
          <EmptyState title={`No ${title.toLowerCase()} yet`} description="Add a rule to get started. A default rule with no conditions always matches." />
        ) : (
          <div className="flex flex-col gap-2">
            {rules.map((rule, index) => {
              const key = ruleKey(rule, index);
              return (
                <div key={key} className="rounded-card border border-border bg-surface-muted p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{rule.name || "(unnamed rule)"}</span>
                        {rule.active ? <Badge variant="success">Active</Badge> : <Badge variant="neutral">Inactive</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {rule.conditions.length === 0
                          ? "Always applies (default)"
                          : rule.conditions.map((c) => conditionSummary(c, fields)).join(" AND ")}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="mr-1 font-mono text-sm">{rule.amount || "—"}</span>
                      <IconButton label={openRule === key ? "Collapse" : "Edit rule"} onClick={() => setOpenRule(openRule === key ? null : key)}>
                        {openRule === key ? "−" : "+"}
                      </IconButton>
                      <IconButton label="Delete rule" onClick={() => onChange(rules.filter((_, i) => i !== index))}>
                        <Trash2 className="h-4 w-4" />
                      </IconButton>
                    </div>
                  </div>

                  {openRule === key ? (
                    <div className="mt-3 flex flex-col gap-3 border-t border-border pt-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Rule name" required>
                          <Input value={rule.name} maxLength={120} onChange={(e) => patchRule(index, { name: e.target.value })} placeholder="e.g. 800–1500 sqft" />
                        </Field>
                        <Field label="Price" required>
                          <Input
                            type="number"
                            min={0}
                            step={10 ** -decimals}
                            value={rule.amount}
                            onChange={(e) => patchRule(index, { amount: e.target.value })}
                            placeholder="e.g. 120"
                          />
                        </Field>
                      </div>

                      <div className="flex items-center gap-2">
                        <Switch checked={rule.active} onCheckedChange={(checked) => patchRule(index, { active: checked })} />
                        <span className="text-sm">Rule is active</span>
                      </div>

                      <div>
                        <div className="mb-2 flex items-center justify-between">
                          <SectionHeading as="h4">Conditions (all must match)</SectionHeading>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={rule.conditions.length >= 10 || fields.length === 0}
                            onClick={() => patchRule(index, {
                              conditions: [...rule.conditions, { fieldId: fields[0]?.fieldId ?? "", operator: "equals", value: "" }],
                            })}
                          >
                            <Plus aria-hidden="true" className="h-4 w-4" />
                            Add condition
                          </Button>
                        </div>
                        {fields.length === 0 ? (
                          <MutedText size="sm">This service has no form fields — only default (always-apply) rules are possible.</MutedText>
                        ) : (
                          <div className="flex flex-col gap-2">
                            {rule.conditions.map((condition, ci) => {
                              const field = fields.find((f) => f.fieldId === condition.fieldId);
                              const allowed = field ? (OPERATORS_BY_FIELD_TYPE[field.type] ?? []) : [];
                              const isPresence = condition.operator === "is_answered" || condition.operator === "is_not_answered";
                              return (
                                <div key={ci} className="flex flex-wrap items-end gap-2 rounded-button border border-border bg-surface p-2">
                                  <Field label="Form field" className="min-w-40">
                                    <Select
                                      value={condition.fieldId}
                                      onChange={(e) => {
                                        const nextField = fields.find((f) => f.fieldId === e.target.value);
                                        const nextOperators = nextField ? (OPERATORS_BY_FIELD_TYPE[nextField.type] ?? []) : [];
                                        const operator = nextOperators.includes(condition.operator) ? condition.operator : nextOperators[0] ?? "equals";
                                        patchRule(index, {
                                          conditions: rule.conditions.map((c, j) => (j === ci ? { ...c, fieldId: e.target.value, operator } : c)),
                                        });
                                      }}
                                    >
                                      {fields.map((f) => (
                                        <option key={f.fieldId} value={f.fieldId}>{f.label}</option>
                                      ))}
                                    </Select>
                                  </Field>
                                  <Field label="Operator" className="min-w-36">
                                    <Select
                                      value={condition.operator}
                                      onChange={(e) => patchRule(index, {
                                        conditions: rule.conditions.map((c, j) => (j === ci ? { ...c, operator: e.target.value as PricingCondition["operator"] } : c)),
                                      })}
                                    >
                                      {allowed.map((op) => <option key={op} value={op}>{operatorLabel(op)}</option>)}
                                    </Select>
                                  </Field>
                                  {!isPresence ? (
                                    <Field label={condition.operator === "between" ? "From" : "Value"} className="min-w-32">
                                      <Input
                                        value={condition.value ?? ""}
                                        maxLength={300}
                                        onChange={(e) => patchRule(index, {
                                          conditions: rule.conditions.map((c, j) => (j === ci ? { ...c, value: e.target.value } : c)),
                                        })}
                                      />
                                    </Field>
                                  ) : null}
                                  {condition.operator === "between" ? (
                                    <Field label="To" className="min-w-32">
                                      <Input
                                        value={condition.value2 ?? ""}
                                        maxLength={300}
                                        onChange={(e) => patchRule(index, {
                                          conditions: rule.conditions.map((c, j) => (j === ci ? { ...c, value2: e.target.value } : c)),
                                        })}
                                      />
                                    </Field>
                                  ) : null}
                                  <IconButton label="Remove condition" onClick={() => patchRule(index, { conditions: rule.conditions.filter((_, j) => j !== ci) })}>
                                    <Trash2 className="h-4 w-4" />
                                  </IconButton>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
