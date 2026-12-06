import type { Metadata } from "next";
import { Navbar } from "@/features/marketing/components/Navbar";
import { Hero } from "@/features/marketing/components/Hero";
import {
  ProblemSolution,
  Features,
  HowItWorks,
  ProductPreview,
  WhyChoose,
  FinalCta,
} from "@/features/marketing/components/Sections";
import { Footer } from "@/features/marketing/components/Footer";
import { APP_NAME } from "@/config/app";

export const metadata: Metadata = {
  title: "NL BizFlow — Service Business Management Platform",
  description:
    "Create a professional business website without coding and manage your services, appointments, invoices and customer requests from one platform. Built for small service businesses.",
  openGraph: {
    title: "NL BizFlow — Your Business, Online and Organised",
    description:
      "Create a professional business website and manage your service operations — all from one platform.",
    type: "website",
    siteName: APP_NAME,
  },
  twitter: {
    card: "summary",
    title: "NL BizFlow — Your Business, Online and Organised",
    description:
      "Create a professional business website and manage your service operations — all from one platform.",
  },
};

export default function LandingPage() {
  return (
    <div className="scroll-smooth">
      <Navbar />
      <main>
        <Hero />
        <ProblemSolution />
        <Features />
        <HowItWorks />
        <ProductPreview />
        <WhyChoose />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}
