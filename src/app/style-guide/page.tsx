"use client";

import { useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  MoreVertical,
  Plus,
  Settings,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  PageContainer,
  Section,
  Stack,
  Inline,
  Grid,
  Card,
  CardHeader,
  CardContent,
  CardFooter,
  Divider,
} from "@/components/ui/layout";
import {
  PageHeading,
  SectionHeading,
  Text,
  MutedText,
  Label,
} from "@/components/ui/typography";
import { Button, IconButton } from "@/components/ui/button";
import {
  Field,
  Input,
  Textarea,
  Select,
  Checkbox,
  Radio,
  Switch,
  SearchInput,
} from "@/components/ui/form";
import {
  Badge,
  Alert,
  ValidationMessage,
  Tooltip,
  Modal,
  ConfirmDialog,
  Toast,
  DropdownMenu,
} from "@/components/ui/feedback";
import {
  Avatar,
  EmptyState,
  Skeleton,
  Spinner,
  StatCard,
  Table,
  THead,
  TH,
  TBody,
  TR,
  TD,
} from "@/components/ui/data-display";

/* Section wrapper with heading for the showcase page */
function ShowcaseSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <Section spacing="loose">
      <Stack gap={6}>
        <SectionHeading as="h3">
          <a href={`#${id}`} className="hover:underline">
            {title}
          </a>
        </SectionHeading>
        {children}
      </Stack>
    </Section>
  );
}

const NAVY = "#202B3C";
const GOLD = "#F5C542";
const WARM = "#FFFCF4";
const GREY = "#F3F4F6";
const BORDER = "#D9DEE5";
const SUCCESS = "#3C8C79";
const WARNING = "#E69A45";
const DANGER = "#D96B66";

const SWATCHES = [
  { name: "Primary Golden Yellow", value: GOLD, bg: GOLD, text: NAVY },
  { name: "Deep Navy", value: NAVY, bg: NAVY, text: "#FFFCF4" },
  { name: "Warm White", value: WARM, bg: WARM, text: NAVY },
  { name: "White", value: "#FFFFFF", bg: "#FFFFFF", text: NAVY },
  { name: "Light Grey", value: GREY, bg: GREY, text: NAVY },
  { name: "Border Grey", value: BORDER, bg: BORDER, text: NAVY },
  { name: "Success Green", value: SUCCESS, bg: SUCCESS, text: "#FFFFFF" },
  { name: "Warning Orange", value: WARNING, bg: WARNING, text: NAVY },
  { name: "Alert Red", value: DANGER, bg: DANGER, text: "#FFFFFF" },
];

export default function StyleGuidePage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [switchOn, setSwitchOn] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  return (
    <main className="min-h-screen bg-warm-white pb-24">
      <PageContainer width="wide" className="pt-12">
        <Stack gap={4}>
          <Badge variant="info">Internal verification surface</Badge>
          <PageHeading>Design system showcase</PageHeading>
          <MutedText>
            Temporary route for verifying the NL BizFlow design system — not a public
            product page. Remove or gate this route before launch.
          </MutedText>
        </Stack>

        <ShowcaseSection id="colours" title="Colour palette">
          <Grid cols={3}>
            {SWATCHES.map((swatch) => (
              <Card key={swatch.name}>
                <CardContent>
                  <div
                    className="mb-4 h-16 rounded-[10px] border border-border"
                    style={{ backgroundColor: swatch.bg }}
                    aria-hidden="true"
                  />
                  <Text className="font-heading font-semibold">{swatch.name}</Text>
                  <MutedText size="sm">{swatch.value}</MutedText>
                </CardContent>
              </Card>
            ))}
          </Grid>
        </ShowcaseSection>

        <Divider />

        <ShowcaseSection id="typography" title="Typography">
          <Stack gap={3} className="max-w-2xl">
            <p className="font-heading text-4xl font-bold tracking-tight">
              Page heading — Plus Jakarta Sans, 700
            </p>
            <p className="font-heading text-xl font-semibold tracking-tight">
              Section heading — Plus Jakarta Sans, 600
            </p>
            <p className="text-[0.9375rem]">
              Body text — Inter, 400. NL BizFlow gives small service businesses a
              professional website and a single dashboard to manage their operations.
            </p>
            <p className="text-sm text-muted-foreground">Muted body text — Inter, 400.</p>
            <p className="font-heading text-sm font-semibold">
              Label / button text — Plus Jakarta Sans, 600
            </p>
          </Stack>
        </ShowcaseSection>

        <Divider />

        <ShowcaseSection id="buttons" title="Buttons">
          <Stack gap={6}>
            <Inline gap={3}>
              <Button variant="primary">Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="destructive">Destructive</Button>
              <Button disabled>Disabled</Button>
              <Button loading>Saving</Button>
            </Inline>
            <Inline gap={3}>
              <Button size="sm">Small</Button>
              <Button size="md">Medium</Button>
              <Button size="lg">Large</Button>
              <Tooltip content="Add a new item">
                <Button variant="primary">
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  With icon
                </Button>
              </Tooltip>
            </Inline>
            <Inline gap={2}>
              <IconButton label="Settings">
                <Settings aria-hidden="true" className="h-5 w-5" />
              </IconButton>
              <IconButton label="More options" variant="ghost">
                <MoreVertical aria-hidden="true" className="h-5 w-5" />
              </IconButton>
              <IconButton label="Delete (destructive)" variant="destructive">
                <Plus aria-hidden="true" className="h-5 w-5" />
              </IconButton>
            </Inline>
          </Stack>
        </ShowcaseSection>

        <Divider />

        <ShowcaseSection id="forms" title="Form controls">
          <Card>
            <CardContent>
              <Grid cols={2}>
                <Stack gap={6}>
                  <Field label="Business name" helperText="Shown on your public website." required>
                    <Input placeholder="e.g. Riverside Plumbing" />
                  </Field>
                  <Field label="Email address" error="Enter a valid email address.">
                    <Input type="email" defaultValue="not-an-email" />
                  </Field>
                  <Field label="Disabled field">
                    <Input disabled defaultValue="Read-only value" />
                  </Field>
                </Stack>
                <Stack gap={6}>
                  <Field label="Category">
                    <Select defaultValue="">
                      <option value="" disabled>
                        Select a category…
                      </option>
                      <option>Plumbing</option>
                      <option>Electrical</option>
                      <option>Cleaning</option>
                    </Select>
                  </Field>
                  <Field label="Description">
                    <Textarea placeholder="Describe your service…" />
                  </Field>
                  <Field label="Search">
                    <SearchInput placeholder="Search customers…" />
                  </Field>
                </Stack>
              </Grid>
              <Divider className="my-6" />
              <Stack gap={4}>
                <Inline gap={6} align="center">
                  <Inline gap={2} align="center">
                    <Checkbox id="demo-check" defaultChecked />
                    <Label htmlFor="demo-check" className="font-normal">
                      Email me appointment updates
                    </Label>
                  </Inline>
                  <Inline gap={2} align="center">
                    <Radio id="demo-radio" name="demo" defaultChecked />
                    <Label htmlFor="demo-radio" className="font-normal">
                      Standard
                    </Label>
                  </Inline>
                  <Inline gap={2} align="center">
                    <Switch checked={switchOn} onCheckedChange={setSwitchOn} />
                    <span className="text-sm">Automatic invoices: {switchOn ? "on" : "off"}</span>
                  </Inline>
                </Inline>
                <ValidationMessage>Inline validation message example.</ValidationMessage>
              </Stack>
            </CardContent>
          </Card>
        </ShowcaseSection>

        <Divider />

        <ShowcaseSection id="cards-stats" title="Cards & stat cards">
          <Grid cols={3}>
            <StatCard label="Total customers" value="128" hint="+4 this week" icon={<Users className="h-5 w-5" />} />
            <StatCard label="Upcoming appointments" value="17" icon={<CalendarDays className="h-5 w-5" />} />
            <StatCard label="Revenue (30 days)" value="$8,420" hint="+12.4% vs prior period" icon={<TrendingUp className="h-5 w-5" />} />
          </Grid>
          <Grid cols={2}>
            <Card interactive>
              <CardHeader>
                <SectionHeading as="h4">Interactive card</SectionHeading>
              </CardHeader>
              <CardContent>
                <Text size="sm">
                  Hover lifts the card by 4px with a soft shadow over 220ms (ease-out).
                </Text>
              </CardContent>
              <CardFooter>
                <Button variant="outline" size="sm">
                  View details
                </Button>
              </CardFooter>
            </Card>
            <Card>
              <CardHeader>
                <SectionHeading as="h4">Static card</SectionHeading>
              </CardHeader>
              <CardContent>
                <Text size="sm">Subtle border, 1px shadow, 16px radius, generous whitespace.</Text>
              </CardContent>
            </Card>
          </Grid>
        </ShowcaseSection>

        <Divider />

        <ShowcaseSection id="badges-alerts" title="Status badges & alerts">
          <Inline gap={2}>
            <Badge variant="pending">Pending</Badge>
            <Badge variant="success">Confirmed</Badge>
            <Badge variant="warning">Awaiting payment</Badge>
            <Badge variant="rejected">Rejected</Badge>
            <Badge variant="neutral">Archived</Badge>
            <Badge variant="info">New</Badge>
          </Inline>
          <Stack gap={3} className="max-w-xl">
            <Alert variant="success" title="Appointment confirmed">
              The customer has been notified by email.
            </Alert>
            <Alert variant="warning" title="Payment overdue">
              Invoice #1042 is 5 days past its due date.
            </Alert>
            <Alert variant="error" title="Submission failed">
              Something went wrong on our side. Please try again.
            </Alert>
            <Alert variant="info" title="Tip">
              You can duplicate a service to create variations faster.
            </Alert>
          </Stack>
        </ShowcaseSection>

        <Divider />

        <ShowcaseSection id="overlays" title="Dialogs, menus & toasts">
          <Inline gap={3}>
            <Button variant="secondary" onClick={() => setModalOpen(true)}>
              Open modal
            </Button>
            <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
              Open confirmation
            </Button>
            <DropdownMenu
              trigger={
                <Button variant="outline">
                  Actions
                  <ChevronDown aria-hidden="true" className="h-4 w-4" />
                </Button>
              }
              items={[
                { label: "Edit details", onSelect: () => setToast("Edit details clicked (info)") },
                { label: "Duplicate", onSelect: () => setToast("Duplicated (success)") },
                { label: "Delete", destructive: true, onSelect: () => setToast("Delete clicked (error)") },
              ]}
            />
            <Button variant="primary" onClick={() => setToast("Changes saved successfully.")}>
              Show toast
            </Button>
          </Inline>

          <Modal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            title="Example modal"
            footer={
              <>
                <Button variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={() => setModalOpen(false)}>Save changes</Button>
              </>
            }
          >
            <Text size="sm">
              Background interaction is blocked while this dialog is open. Press Escape or
              use the close button to dismiss; focus is trapped inside.
            </Text>
          </Modal>

          <ConfirmDialog
            open={confirmOpen}
            onClose={() => setConfirmOpen(false)}
            onConfirm={() => setToast("Item deleted (demo).")}
            title="Delete this service?"
            description="This action cannot be undone. The service will be removed from your public website."
            confirmLabel="Delete"
            destructive
          />

          {toast ? (
            <Stack gap={2} className="fixed bottom-6 right-6 z-50 w-80">
              <Toast variant="success" message={toast} onDismiss={() => setToast(null)} />
            </Stack>
          ) : null}
        </ShowcaseSection>

        <Divider />

        <ShowcaseSection id="data" title="Data display, loading & empty states">
          <Stack gap={6}>
            <Table>
              <THead>
                <TH>Customer</TH>
                <TH>Service</TH>
                <TH>Status</TH>
                <TH className="text-right">Amount</TH>
              </THead>
              <TBody>
                <TR>
                  <TD>
                    <Inline gap={3}>
                      <Avatar name="Amira Hassan" size="sm" />
                      <span className="font-medium">Amira Hassan</span>
                    </Inline>
                  </TD>
                  <TD>Deep cleaning</TD>
                  <TD>
                    <Badge variant="success">Confirmed</Badge>
                  </TD>
                  <TD className="text-right font-medium">$120.00</TD>
                </TR>
                <TR>
                  <TD>
                    <Inline gap={3}>
                      <Avatar name="Ben Carter" size="sm" />
                      <span className="font-medium">Ben Carter</span>
                    </Inline>
                  </TD>
                  <TD>Tap repair</TD>
                  <TD>
                    <Badge variant="pending">Pending</Badge>
                  </TD>
                  <TD className="text-right font-medium">$45.00</TD>
                </TR>
                <TR>
                  <TD>
                    <Inline gap={3}>
                      <Avatar name="Chen Wei" size="sm" />
                      <span className="font-medium">Chen Wei</span>
                    </Inline>
                  </TD>
                  <TD>Full rewire</TD>
                  <TD>
                    <Badge variant="rejected">Cancelled</Badge>
                  </TD>
                  <TD className="text-right font-medium">$0.00</TD>
                </TR>
              </TBody>
            </Table>

            <Inline gap={6} align="start">
              <Card className="w-full max-w-xs">
                <CardContent>
                  <Text className="font-heading font-semibold">Skeleton loading</Text>
                  <Stack gap={2} className="mt-3">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-4 w-2/3" />
                  </Stack>
                </CardContent>
              </Card>
              <Card className="w-full max-w-xs">
                <CardContent>
                  <Text className="font-heading font-semibold">Spinner</Text>
                  <div className="mt-3 flex justify-center">
                    <Spinner />
                  </div>
                </CardContent>
              </Card>
            </Inline>

            <EmptyState
              title="No service requests yet"
              description="When customers submit requests through your website, they will appear here."
              action={
                <Button variant="secondary">
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  Create a service
                </Button>
              }
            />
          </Stack>
        </ShowcaseSection>
      </PageContainer>
    </main>
  );
}
