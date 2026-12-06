import {
  CalendarDays,
  FileText,
  Globe,
  LayoutTemplate,
  MessageSquareHeart,
  MonitorSmartphone,
  Settings2,
  Star,
  Wrench,
  ArrowRight,
  CircleDollarSign,
  Inbox,
  ClipboardList,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Grid, PageContainer, Section, Stack } from "@/components/ui/layout";
import { PageHeading, SectionHeading, Text, MutedText } from "@/components/ui/typography";
import { Alert } from "@/components/ui/feedback";
import { DashboardMockup } from "@/features/marketing/components/DashboardMockup";

/* ── Section C — Problem & Solution ─────────────────────────── */

const PROBLEMS = [
  {
    icon: Globe,
    title: "No professional online presence",
    body: "Customers look for services online first — but getting a website built is expensive and technical.",
  },
  {
    icon: MessageSquareHeart,
    title: "Scattered communication",
    body: "Requests arrive through calls, texts and chat apps, making it easy to lose track of enquiries.",
  },
  {
    icon: ClipboardList,
    title: "Manual coordination",
    body: "Appointments are arranged by hand, leading to double bookings and missed follow-ups.",
  },
  {
    icon: FileText,
    title: "Disorganised service information",
    body: "Pricing and service details live in notes and memory instead of one reliable place.",
  },
];

export function ProblemSolution() {
  return (
    <Section className="bg-surface">
      <PageContainer>
        <Stack gap={10}>
          <Stack gap={3} className="max-w-2xl">
            <SectionHeading>Running a service business shouldn&apos;t be this scattered</SectionHeading>
            <MutedText>
              Most small service businesses face the same daily friction — not because
              owners lack skill, but because their tools are pieced together.
            </MutedText>
          </Stack>
          <Grid cols={4}>
            {PROBLEMS.map((problem) => (
              <Card key={problem.title}>
                <CardContent className="flex flex-col gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 items-center justify-center rounded-button bg-danger-soft text-[#a04340]"
                  >
                    <problem.icon className="h-5 w-5" />
                  </span>
                  <Text className="font-heading font-semibold">{problem.title}</Text>
                  <MutedText size="sm">{problem.body}</MutedText>
                </CardContent>
              </Card>
            ))}
          </Grid>
          <Card className="border-primary/40 bg-primary-soft/40">
            <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-button bg-primary text-navy"
              >
                <Wrench className="h-5 w-5" />
              </span>
              <Stack gap={1}>
                <Text className="font-heading font-semibold">NL BizFlow brings it into one place</Text>
                <MutedText size="sm">
                  One platform for your public website, customer requests, appointments,
                  invoices and reviews — designed for owners without technical background.
                </MutedText>
              </Stack>
            </CardContent>
          </Card>
        </Stack>
      </PageContainer>
    </Section>
  );
}

/* ── Section D — Core Features ──────────────────────────────── */

const FEATURES = [
  {
    icon: LayoutTemplate,
    title: "Ready-Made Website Templates",
    body: "Select a professional template and create a personalised business website without coding.",
  },
  {
    icon: Globe,
    title: "Personalised Business Website",
    body: "Publish a business-specific website and share a unique public URL with your customers.",
  },
  {
    icon: Settings2,
    title: "Service Management",
    body: "Configure your services with descriptions, durations and the pricing modes that fit your business.",
  },
  {
    icon: Inbox,
    title: "Customer Request Management",
    body: "Receive and manage customer service requests in one organised place.",
  },
  {
    icon: CalendarDays,
    title: "Appointments & Availability",
    body: "Set your operating hours and manage appointment availability for your customers.",
  },
  {
    icon: CircleDollarSign,
    title: "Invoice Management",
    body: "Generate invoices for customers after a service is completed.",
  },
  {
    icon: Star,
    title: "Customer Reviews",
    body: "Collect reviews from customers after completed services to build trust.",
  },
  {
    icon: MonitorSmartphone,
    title: "Business Overview",
    body: "View basic information about how your business is performing over time.",
  },
];

export function Features() {
  return (
    <Section id="features" spacing="loose">
      <PageContainer>
        <Stack gap={10}>
          <Stack gap={3} className="mx-auto max-w-2xl text-center">
            <SectionHeading as="h2" className="text-2xl sm:text-3xl">
              Everything a service business needs
            </SectionHeading>
            <MutedText>
              NL BizFlow combines your public website and day-to-day service operations
              in a single platform.
            </MutedText>
          </Stack>
          <Grid cols={4}>
            {FEATURES.map((feature) => (
              <Card key={feature.title} interactive>
                <CardContent className="flex flex-col gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 items-center justify-center rounded-button bg-navy-soft text-navy"
                  >
                    <feature.icon className="h-5 w-5" />
                  </span>
                  <Text className="font-heading font-semibold">{feature.title}</Text>
                  <MutedText size="sm">{feature.body}</MutedText>
                </CardContent>
              </Card>
            ))}
          </Grid>
        </Stack>
      </PageContainer>
    </Section>
  );
}

/* ── Section E — How It Works ───────────────────────────────── */

const STEPS = [
  {
    title: "Create Your Business",
    body: "Register and enter basic information about your business.",
  },
  {
    title: "Set Up Your Services",
    body: "Add service details and configure how each one is priced.",
  },
  {
    title: "Choose Your Website Template",
    body: "Select a ready-made design that fits your business.",
  },
  {
    title: "Publish Your Website",
    body: "Preview and publish your personalised website with its own unique URL.",
  },
  {
    title: "Manage Your Business",
    body: "Receive customer requests and manage appointments and service operations through your dashboard.",
  },
];

export function HowItWorks() {
  return (
    <Section id="how-it-works" className="bg-surface" spacing="loose">
      <PageContainer>
        <Stack gap={10}>
          <Stack gap={3} className="mx-auto max-w-2xl text-center">
            <SectionHeading as="h2" className="text-2xl sm:text-3xl">
              From setup to published website in five steps
            </SectionHeading>
            <MutedText>No technical knowledge needed at any point.</MutedText>
          </Stack>
          <ol className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-5">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex">
                <Card className="w-full">
                  <CardContent className="flex flex-col gap-3">
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-primary font-heading text-base font-bold text-navy"
                    >
                      {index + 1}
                    </span>
                    <Text className="font-heading font-semibold">{step.title}</Text>
                    <MutedText size="sm">{step.body}</MutedText>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        </Stack>
      </PageContainer>
    </Section>
  );
}

/* ── Section F — Product Preview ────────────────────────────── */

function BrowserFrame({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 border-b border-border bg-surface-muted px-4 py-2.5">
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-border-subtle" />
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-border-subtle" />
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-border-subtle" />
        <span className="ml-3 truncate rounded-full bg-surface px-3 py-1 text-xs text-muted-foreground">
          {url}
        </span>
      </div>
      {children}
    </Card>
  );
}

function PublicSitePreview() {
  return (
    <BrowserFrame url="nlbizflow.com/b/your-business">
      <div className="flex flex-col gap-4 bg-warm-white p-5">
        <div className="h-20 rounded-card bg-navy-soft" aria-hidden="true" />
        <div className="flex flex-wrap gap-2">
          {["Services", "About", "Book"].map((tab) => (
            <span
              key={tab}
              className="rounded-full bg-surface-muted px-3 py-1 text-xs font-medium text-muted-foreground"
            >
              {tab}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="rounded-card border border-border bg-surface p-3">
              <div className="mb-2 h-2 w-2/3 rounded-full bg-surface-muted" aria-hidden="true" />
              <div className="h-2 w-1/2 rounded-full bg-surface-muted" aria-hidden="true" />
            </div>
          ))}
        </div>
        <div className="rounded-button bg-primary px-3 py-2 text-center font-heading text-xs font-semibold text-navy">
          Request a Service
        </div>
      </div>
    </BrowserFrame>
  );
}

function CustomerRequestPreview() {
  return (
    <BrowserFrame url="your-business website — request form">
      <div className="flex flex-col gap-3 bg-surface p-5">
        <p className="font-heading text-sm font-semibold text-foreground">Request a service</p>
        {["Your name", "Contact number", "Preferred date"].map((label) => (
          <div key={label} className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">{label}</span>
            <div className="h-9 rounded-input border border-border bg-warm-white" aria-hidden="true" />
          </div>
        ))}
        <div className="h-20 rounded-input border border-border bg-warm-white" aria-hidden="true" />
        <div className="rounded-button bg-navy px-3 py-2.5 text-center font-heading text-xs font-semibold text-warm-white">
          Submit Request
        </div>
      </div>
    </BrowserFrame>
  );
}

export function ProductPreview() {
  return (
    <Section spacing="loose">
      <PageContainer width="wide">
        <Stack gap={10}>
          <Stack gap={3} className="mx-auto max-w-2xl text-center">
            <SectionHeading as="h2" className="text-2xl sm:text-3xl">
              One platform, two experiences
            </SectionHeading>
            <MutedText>
              A public website your customers see, and an owner dashboard you manage
              everything from. The illustrations below show the intended experience —
              these surfaces are delivered across upcoming phases.
            </MutedText>
          </Stack>
          <Alert variant="info" title="Illustrative previews">
            The mockups on this page demonstrate the intended interface using the NL
            BizFlow design system. They are not live product data.
          </Alert>
          <Grid cols={3}>
            <Stack gap={2}>
              <p className="font-heading text-sm font-semibold text-navy">Owner dashboard</p>
              <DashboardMockup />
            </Stack>
            <Stack gap={2}>
              <p className="font-heading text-sm font-semibold text-navy">Public business website</p>
              <PublicSitePreview />
            </Stack>
            <Stack gap={2}>
              <p className="font-heading text-sm font-semibold text-navy">Customer request</p>
              <CustomerRequestPreview />
            </Stack>
          </Grid>
        </Stack>
      </PageContainer>
    </Section>
  );
}

/* ── Section G — Why Choose ─────────────────────────────────── */

const REASONS = [
  {
    title: "No coding required",
    body: "Create a complete business website through simple setup steps.",
  },
  {
    title: "Ready-made templates",
    body: "Start from professional designs instead of a blank page.",
  },
  {
    title: "A website dedicated to your business",
    body: "Every business gets its own public URL — not a listing inside someone else's directory.",
  },
  {
    title: "Centralised operations",
    body: "Requests, appointments, invoices and reviews live in one dashboard.",
  },
  {
    title: "Easier request tracking",
    body: "See every customer request's status without digging through messages.",
  },
  {
    title: "A consistent experience",
    body: "One way of managing your business, day after day.",
  },
];

export function WhyChoose() {
  return (
    <Section id="why" className="bg-surface" spacing="loose">
      <PageContainer>
        <Stack gap={10}>
          <Stack gap={3} className="mx-auto max-w-2xl text-center">
            <SectionHeading as="h2" className="text-2xl sm:text-3xl">
              Why choose NL BizFlow
            </SectionHeading>
          </Stack>
          <Grid cols={3}>
            {REASONS.map((reason) => (
              <Card key={reason.title}>
                <CardContent className="flex items-start gap-3">
                  <ArrowRight aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-[#8a5a1e]" />
                  <Stack gap={1}>
                    <Text className="font-heading font-semibold">{reason.title}</Text>
                    <MutedText size="sm">{reason.body}</MutedText>
                  </Stack>
                </CardContent>
              </Card>
            ))}
          </Grid>
        </Stack>
      </PageContainer>
    </Section>
  );
}

/* ── Section H — Final CTA ──────────────────────────────────── */

export function FinalCta() {
  return (
    <Section spacing="loose">
      <PageContainer width="narrow">
        <Card className="overflow-hidden border-navy/20 bg-navy">
          <CardContent className="flex flex-col items-center gap-5 py-12 text-center">
            <PageHeading as="h2" className="text-warm-white sm:text-4xl">
              Ready to Bring Your Business Online?
            </PageHeading>
            <p className="max-w-md text-lg text-warm-white/80">
              Create your business website and manage your services with NL BizFlow.
            </p>
            <a href="/get-started">
              <Button size="lg">Get Started</Button>
            </a>
          </CardContent>
        </Card>
      </PageContainer>
    </Section>
  );
}
