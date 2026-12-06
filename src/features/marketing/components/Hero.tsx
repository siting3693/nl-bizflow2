import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { Inline, Stack } from "@/components/ui/layout";
import { DashboardMockup } from "@/features/marketing/components/DashboardMockup";

/**
 * Hero section: value proposition + CTAs + illustrative product mockup.
 */
export function Hero() {
  return (
    <section className="relative overflow-hidden">
      {/* Restrained warm accent wash — not a saturated gradient */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-72 bg-[radial-gradient(60%_100%_at_50%_0%,var(--color-primary-soft),transparent)]"
      />
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-16 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8 lg:pb-24 lg:pt-24">
        <Stack gap={6}>
          <Badge variant="info" className="w-fit">
            <Sparkles aria-hidden="true" className="h-3 w-3" />
            For small service businesses
          </Badge>
          <h1 className="font-heading text-4xl font-bold leading-[1.15] tracking-tight text-navy sm:text-5xl">
            Your Business,{" "}
            <span className="relative inline-block">
              Online and Organised.
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-1 h-3 bg-primary/50"
              />
            </span>
          </h1>
          <p className="max-w-lg text-lg text-muted-foreground">
            Create a professional business website and manage your services,
            appointments and customers — all from one platform. No coding required.
          </p>
          <Inline gap={3}>
            <a href="/get-started">
              <Button size="lg">Get Started</Button>
            </a>
            <a href="#features">
              <Button size="lg" variant="outline">
                Explore Features
              </Button>
            </a>
          </Inline>
          <p className="text-sm text-muted-foreground">
            Built for beauty salons, repair services, cleaners, tutors, photographers
            and other appointment-based businesses.
          </p>
        </Stack>
        <div className="lg:justify-self-end">
          <DashboardMockup />
        </div>
      </div>
    </section>
  );
}
