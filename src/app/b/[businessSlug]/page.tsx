import PlaceholderPage from "@/components/shared/PlaceholderPage";

/**
 * Architectural route target: /b/[businessSlug] — public business website.
 * Implemented in a later phase.
 */
export default async function BusinessWebsitePage({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}) {
  const { businessSlug } = await params;

  return (
    <PlaceholderPage
      title="Business website"
      description={`Route target: /b/[businessSlug] — the public website for business "${businessSlug}" will be implemented in a later phase.`}
    />
  );
}
