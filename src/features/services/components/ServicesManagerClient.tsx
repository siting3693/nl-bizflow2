"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  Banknote,
  ClipboardList,
  FilePlus2,
  Pencil,
  Power,
  PowerOff,
  Plus,
} from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/layout";
import { SectionHeading, MutedText } from "@/components/ui/typography";
import { Alert, Badge, Modal, ConfirmDialog } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/data-display";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import {
  createService,
  updateService,
  setServiceStatus,
  reorderServices,
} from "@/lib/services/client-actions";
import type { ServiceRecord, ServiceStatus } from "@/types/services";
import { ServiceFormBuilder } from "./ServiceFormBuilder";

/**
 * Dedicated service management interface (Phase 8): list, create, edit,
 * activate/deactivate and reorder services; open the per-service request
 * form builder. Services are independent of the website builder —
 * publishing (in the builder) is what exposes them publicly.
 */

type Props = {
  businessId: string;
  businessName: string;
  initialServices: ServiceRecord[];
};

type EditorState =
  | { mode: "closed" }
  | { mode: "create" }
  | { mode: "edit"; service: ServiceRecord }
  | { mode: "form"; service: ServiceRecord };

export function ServicesManagerClient({ businessId, businessName, initialServices }: Props) {
  const [services, setServices] = useState<ServiceRecord[]>(initialServices);
  const [editor, setEditor] = useState<EditorState>({ mode: "closed" });
  const [actionError, setActionError] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [confirmToggle, setConfirmToggle] = useState<{ service: ServiceRecord; next: ServiceStatus } | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ServiceStatus>("all");

  const applyService = useCallback((service: ServiceRecord) => {
    setServices((prev) => {
      const idx = prev.findIndex((s) => s.serviceId === service.serviceId);
      if (idx === -1) return [...prev, service];
      const next = [...prev];
      next[idx] = service;
      return next;
    });
  }, []);

  async function handleCreate(name: string, description: string, summary?: string, category?: string) {
    setWorking("create");
    setActionError(null);
    const result = await createService(businessId, name, description, summary, category);
    setWorking(null);
    if (result.ok && result.service) {
      applyService(result.service);
      setEditor({ mode: "closed" });
    } else {
      setActionError(result.error ?? "Creating the service failed.");
    }
  }

  async function handleUpdate(serviceId: string, name: string, description: string, summary?: string, category?: string) {
    setWorking("update");
    setActionError(null);
    const result = await updateService(businessId, serviceId, name, description, summary, category);
    setWorking(null);
    if (result.ok && result.service) {
      applyService(result.service);
      setEditor({ mode: "closed" });
    } else {
      setActionError(result.error ?? "Saving failed. Your changes are preserved.");
    }
  }

  async function handleToggleStatus() {
    if (!confirmToggle) return;
    const { service, next } = confirmToggle;
    setConfirmToggle(null);
    setWorking(`status-${service.serviceId}`);
    setActionError(null);
    const result = await setServiceStatus(businessId, service.serviceId, next);
    setWorking(null);
    if (result.ok && result.service) {
      applyService(result.service);
    } else {
      setActionError(result.error ?? "Changing the status failed.");
    }
  }

  async function handleMove(service: ServiceRecord, direction: -1 | 1) {
    const idx = services.findIndex((s) => s.serviceId === service.serviceId);
    const target = idx + direction;
    if (idx === -1 || target < 0 || target >= services.length) return;
    const ordered = [...services];
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(target, 0, moved);
    setServices(ordered); // optimistic; server transaction is authoritative
    setActionError(null);
    const result = await reorderServices(businessId, ordered.map((s) => s.serviceId));
    if (result.ok && result.services) {
      setServices(result.services);
    } else {
      setServices(services); // revert on failure
      setActionError(result.error ?? "Reordering failed. The original order was restored.");
    }
  }

  const sorted = [...services].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
  const activeCount = services.filter((s) => s.status === "active").length;
  const inactiveCount = services.length - activeCount;
  const formsSaved = services.filter((s) => s.formVersionId).length;
  const visible = sorted.filter((s) => {
    if (statusFilter !== "all" && s.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q) ||
      (s.category ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex flex-col gap-4">
      {actionError ? (
        <Alert variant="error" title="Action failed">{actionError}</Alert>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <SectionHeading as="h3">Your services</SectionHeading>
        <Button onClick={() => { setActionError(null); setEditor({ mode: "create" }); }}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          New service
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {services.length} total · {activeCount} active · {inactiveCount} inactive · {formsSaved} with a request form
        </span>
      </div>

      {sorted.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, description or category"
            className="max-w-xs"
            aria-label="Search services"
          />
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            aria-label="Filter by status"
            className="max-w-48"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </div>
      ) : null}

      {sorted.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={<FilePlus2 className="h-8 w-8" />}
              title="No services yet"
              description={`Add the first service for ${businessName}. Each service can have its own request form.`}
            />
          </CardContent>
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              title="No matching services"
              description="No services match the current search or filter. Adjust them to see more."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map((service, index) => (
            <Card key={service.serviceId}>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-heading font-semibold">{service.name}</h4>
                      {service.status === "active" ? (
                        <Badge variant="success">Active</Badge>
                      ) : (
                        <Badge variant="neutral">Inactive</Badge>
                      )}
                      {service.formVersionId ? (
                        <Badge variant="info">Form saved</Badge>
                      ) : (
                        <Badge variant="warning">No request form</Badge>
                      )}
                    </div>
                    {service.description ? (
                      <p className="mt-1 text-sm text-muted-foreground">{service.description}</p>
                    ) : null}
                    {service.summary ? (
                      <p className="mt-1 text-sm">{service.summary}</p>
                    ) : null}
                    {service.category ? (
                      <Badge variant="info">{service.category}</Badge>
                    ) : null}
                    <MutedText size="sm" className="mt-1">
                      {service.formFields.length > 0
                        ? `${service.formFields.length} form field${service.formFields.length === 1 ? "" : "s"}`
                        : "No form fields yet"}
                    </MutedText>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <IconButton
                      label="Move up"
                      disabled={index === 0 || working !== null}
                      onClick={() => handleMove(service, -1)}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </IconButton>
                    <IconButton
                      label="Move down"
                      disabled={index === sorted.length - 1 || working !== null}
                      onClick={() => handleMove(service, 1)}
                    >
                      <ArrowDown className="h-4 w-4" />
                    </IconButton>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link href={`/owner/businesses/${businessId}/services/${service.serviceId}/pricing`}>
                    <Button
                      variant="outline"
                      onClick={() => setActionError(null)}
                    >
                      <Banknote aria-hidden="true" className="h-4 w-4" />
                      Pricing
                    </Button>
                  </Link>
                  <Button
                    variant="outline"
                    onClick={() => { setActionError(null); setEditor({ mode: "form", service }); }}
                  >
                    <ClipboardList aria-hidden="true" className="h-4 w-4" />
                    Request form
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => { setActionError(null); setEditor({ mode: "edit", service }); }}
                  >
                    <Pencil aria-hidden="true" className="h-4 w-4" />
                    Edit details
                  </Button>
                  {service.status === "active" ? (
                    <Button
                      variant="outline"
                      loading={working === `status-${service.serviceId}`}
                      onClick={() => setConfirmToggle({ service, next: "inactive" })}
                    >
                      <PowerOff aria-hidden="true" className="h-4 w-4" />
                      Deactivate
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      loading={working === `status-${service.serviceId}`}
                      onClick={() => setConfirmToggle({ service, next: "active" })}
                    >
                      <Power aria-hidden="true" className="h-4 w-4" />
                      Activate
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create / edit details modal */}
      {editor.mode === "create" || editor.mode === "edit" ? (
        <ServiceDetailsModal
          key={editor.mode === "edit" ? editor.service.serviceId : "create"}
          title={editor.mode === "create" ? "New service" : `Edit ${editor.service.name}`}
          initialName={editor.mode === "edit" ? editor.service.name : ""}
          initialDescription={editor.mode === "edit" ? editor.service.description : ""}
          initialSummary={editor.mode === "edit" ? (editor.service.summary ?? "") : ""}
          initialCategory={editor.mode === "edit" ? (editor.service.category ?? "") : ""}
          working={working === "create" || working === "update"}
          onCancel={() => setEditor({ mode: "closed" })}
          onSubmit={(name, description, summary, category) =>
            editor.mode === "create"
              ? handleCreate(name, description, summary, category)
              : handleUpdate(editor.service.serviceId, name, description, summary, category)
          }
        />
      ) : null}

      {/* Activation guard + deactivation confirmation */}
      {confirmToggle ? (
        confirmToggle.next === "active" && !confirmToggle.service.formVersionId ? (
          <ConfirmDialog
            open
            onClose={() => setConfirmToggle(null)}
            onConfirm={() => setConfirmToggle(null)}
            title="Cannot activate yet"
            description="This service has no saved request form. Open “Request form”, build the form and save it — then activate the service."
            confirmLabel="Understood"
          />
        ) : (
          <ConfirmDialog
            open
            onClose={() => setConfirmToggle(null)}
            onConfirm={handleToggleStatus}
            title={confirmToggle.next === "active" ? "Activate service?" : "Deactivate service?"}
            description={
              confirmToggle.next === "active"
                ? "The service will appear on your public website the next time you publish it."
                : "The service will be hidden from your public website the next time you publish it. Its details and form are kept."
            }
            confirmLabel={confirmToggle.next === "active" ? "Activate" : "Deactivate"}
            destructive={confirmToggle.next !== "active"}
          />
        )
      ) : null}

      {/* Form builder modal */}
      {editor.mode === "form" ? (
        <ServiceFormBuilder
          key={editor.service.serviceId}
          businessId={businessId}
          service={editor.service}
          onClose={() => setEditor({ mode: "closed" })}
          onSaved={(service) => {
            applyService(service);
            setEditor({ mode: "closed" });
          }}
        />
      ) : null}

      <p className="text-sm text-muted-foreground">
        Services are managed here, independently of the website builder. Changes become
        public only when you publish the website from{" "}
        <Link href={`/owner/businesses/${businessId}/website`} className="underline hover:text-foreground">
          the website builder
        </Link>
        .
      </p>
    </div>
  );
}

function ServiceDetailsModal({
  title,
  initialName,
  initialDescription,
  initialSummary,
  initialCategory,
  working,
  onCancel,
  onSubmit,
}: {
  title: string;
  initialName: string;
  initialDescription: string;
  initialSummary: string;
  initialCategory: string;
  working: boolean;
  onCancel: () => void;
  onSubmit: (name: string, description: string, summary?: string, category?: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [summary, setSummary] = useState(initialSummary);
  const [category, setCategory] = useState(initialCategory);
  const valid =
    name.trim().length > 0 &&
    name.length <= 100 &&
    description.length <= 1000 &&
    summary.length <= 200 &&
    category.length <= 60;

  return (
    <Modal
      open
      onClose={onCancel}
      title={title}
      footer={
        <>
          <Button variant="outline" onClick={onCancel} disabled={working}>Cancel</Button>
          <Button loading={working} disabled={!valid} onClick={() => onSubmit(name, description, summary.trim() || undefined, category.trim() || undefined)}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Service name" required helperText="Shown to customers on your website (max 100 characters).">
          <Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="e.g. Deep cleaning" />
        </Field>
        <Field label="Description" required helperText="What does this service include? (max 1000 characters).">
          <Textarea
            value={description}
            maxLength={1000}
            rows={4}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What does this service include?"
          />
        </Field>
        <Field label="Summary (optional)" helperText="Short marketing line for cards and listings (max 200 characters).">
          <Input value={summary} maxLength={200} onChange={(e) => setSummary(e.target.value)} placeholder="e.g. From €80 — same-week availability" />
        </Field>
        <Field label="Category (optional)" helperText="Your own grouping label, e.g. “Residential” (max 60 characters).">
          <Input value={category} maxLength={60} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Residential" />
        </Field>
      </div>
    </Modal>
  );
}
