import { CheckCircle2, Clock, LayoutDashboard } from "lucide-react";
import { Badge } from "@/components/ui/feedback";
import { Card, Inline, Stack } from "@/components/ui/layout";

/**
 * Illustrative owner-dashboard mockup rendered with design-system components.
 * All content is generic interface illustration — no fabricated business data,
 * statistics or customer records presented as real. Exported so both the Hero
 * and the Product Preview section can use the same visual language.
 */
export function DashboardMockup() {
  return (
    <Card className="w-full overflow-hidden">
      <div className="flex items-center gap-2 border-b border-border bg-surface-muted px-4 py-2.5">
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-border-subtle" />
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-border-subtle" />
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-border-subtle" />
        <span className="ml-3 rounded-full bg-surface px-3 py-1 text-xs text-muted-foreground">
          app.nlbizflow.com/owner
        </span>
      </div>
      <div className="grid gap-0 sm:grid-cols-[140px_1fr]">
        {/* Sidebar */}
        <div className="hidden flex-col gap-1 border-r border-border p-3 sm:flex">
          <Inline gap={2} className="rounded-button bg-navy-soft px-2.5 py-2">
            <LayoutDashboard aria-hidden="true" className="h-4 w-4 text-navy" />
            <span className="font-heading text-xs font-semibold text-navy">Overview</span>
          </Inline>
          {["Requests", "Appointments", "Invoices", "Services"].map((item) => (
            <span
              key={item}
              className="rounded-button px-2.5 py-2 font-heading text-xs font-medium text-muted-foreground"
            >
              {item}
            </span>
          ))}
        </div>
        {/* Content */}
        <div className="p-4">
          <Inline gap={2}>
            <Badge variant="pending">3 pending requests</Badge>
            <Badge variant="success">1 confirmed</Badge>
          </Inline>
          <Stack gap={2} className="mt-3">
            {[
              { title: "Home cleaning — 2h session", status: "New request", variant: "info" as const },
              { title: "Follow-up visit", status: "Scheduled", variant: "success" as const },
              { title: "Quote review", status: "Awaiting reply", variant: "pending" as const },
            ].map((row) => (
              <div
                key={row.title}
                className="flex items-center justify-between rounded-button border border-border px-3 py-2.5"
              >
                <Inline gap={2}>
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-success" />
                  <span className="text-xs font-medium text-foreground">{row.title}</span>
                </Inline>
                <Badge variant={row.variant}>{row.status}</Badge>
              </div>
            ))}
          </Stack>
          <Inline gap={2} className="mt-3 rounded-button bg-primary-soft px-3 py-2.5">
            <Clock aria-hidden="true" className="h-4 w-4 text-[#8a5a1e]" />
            <span className="text-xs font-medium text-[#8a5a1e]">
              Illustrative preview — dashboard arrives in a later phase
            </span>
          </Inline>
        </div>
      </div>
    </Card>
  );
}
