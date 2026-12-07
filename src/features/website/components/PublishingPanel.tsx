"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Radio,
  RadioOff,
  Send,
  TriangleAlert,
} from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/layout";
import { SectionHeading } from "@/components/ui/typography";
import { Alert, Badge, Modal } from "@/components/ui/feedback";
import {
  fetchPublishingStatus,
  publishWebsite,
  unpublishWebsite,
  type PublishingStatus,
} from "@/lib/website/client-actions";

type Props = {
  businessId: string;
  businessSlug: string;
  isDirty: boolean;
};

function formatTime(ts: number | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Owner publishing management panel (Phase 7). Shows status, public URL,
 * publish/unpublish controls with confirmations. Status is loaded from the
 * server; success messages appear only after server confirmation.
 */
export function PublishingPanel({ businessId, businessSlug, isDirty }: Props) {
  const router = useRouter();
  const [publishing, setPublishing] = useState<PublishingStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  const [working, setWorking] = useState<"publish" | "unpublish" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function load() {
    fetchPublishingStatus(businessId).then((result) => {
      if (result.ok && result.publishing) {
        setPublishing(result.publishing);
        setLoadError(null);
      } else {
        setLoadError(result.error ?? "Could not load publishing status.");
      }
    });
  }

  // Reload whenever the draft's dirty state transitions (save clears isDirty)
  // so the publish button state always reflects the server's saved status.
  useEffect(load, [businessId, isDirty]);

  const publicPath = `/b/${businessSlug}`;
  const absoluteUrl = typeof window !== "undefined" ? `${window.location.origin}${publicPath}` : publicPath;
  const isPublished = publishing?.publishStatus === "published";

  async function handlePublish() {
    setWorking("publish");
    setActionError(null);
    // If there are unsaved in-editor changes, save semantics live in the
    // builder; publishing snapshots the SERVER's saved draft. The builder
    // disables publish while dirty, so reaching here means the draft is saved.
    const result = await publishWebsite(businessId);
    setWorking(null);
    if (result.ok) {
      setConfirmPublish(false);
      load();
      router.refresh();
    } else {
      setActionError(result.error ?? "Publishing failed. The current published website is unchanged.");
    }
  }

  async function handleUnpublish() {
    setWorking("unpublish");
    setActionError(null);
    const result = await unpublishWebsite(businessId);
    setWorking(null);
    if (result.ok) {
      setConfirmUnpublish(false);
      load();
      router.refresh();
    } else {
      setActionError(result.error ?? "Unpublishing failed. Please try again.");
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(absoluteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setActionError("Could not copy the URL. Please copy it manually.");
    }
  }

  const statusBadge = publishing === null ? (
    <Badge variant="neutral">Loading…</Badge>
  ) : isPublished ? (
    publishing.hasUnpublishedChanges || publishing.hasServiceChanges ? (
      <Badge variant="warning">Unpublished changes</Badge>
    ) : (
      <Badge variant="success">Published</Badge>
    )
  ) : (
    <Badge variant="pending">Draft — not published</Badge>
  );

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <SectionHeading as="h4">Publishing</SectionHeading>
          {statusBadge}
        </div>

        {loadError ? (
          <Alert variant="error" title="Could not load publishing status">{loadError}</Alert>
        ) : null}

        {publishing ? (
          <dl className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
            <div>
              <dt className="font-medium">Last published</dt>
              <dd>{formatTime(publishing.publishedAt)}</dd>
            </div>
          </dl>
        ) : null}

        {isPublished ? (
          <div className="flex flex-col gap-2 rounded-card border border-border bg-surface-muted p-3">
            <div className="flex items-center gap-2 text-sm">
              <Globe aria-hidden="true" className="h-4 w-4 shrink-0 text-success" />
              <span className="font-medium text-foreground">Public website live at</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-button border border-border bg-surface px-2 py-1.5 font-mono text-[0.8125rem]">
                {absoluteUrl}
              </code>
              <IconButton label={copied ? "Copied" : "Copy public URL"} onClick={handleCopy}>
                {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
              </IconButton>
              <a href={publicPath} target="_blank" rel="noopener noreferrer">
                <IconButton label="Open public website">
                  <ExternalLink className="h-4 w-4" />
                </IconButton>
              </a>
            </div>
            {publishing?.hasUnpublishedChanges || publishing?.hasServiceChanges ? (
              <p className="flex items-start gap-1.5 text-sm text-[#8a5a1e]">
                <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                {publishing.hasUnpublishedChanges
                  ? "You have saved changes that are not live yet. Visitors still see the previously published version."
                  : "Your services changed since the last publish — the live website still shows the previously published services. Publish to update them."}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            This website is not publicly accessible yet. Publish it to make it available at{" "}
            <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-[0.8125rem]">{publicPath}</code>.
          </p>
        )}

        {actionError ? (
          <Alert variant="error" title="Action failed">{actionError}</Alert>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {isPublished ? (
            <Button variant="outline" onClick={() => { setActionError(null); setConfirmUnpublish(true); }} disabled={working !== null}>
              <RadioOff aria-hidden="true" className="h-4 w-4" />
              Unpublish Website
            </Button>
          ) : null}
          {isDirty ? (
            <Button disabled title="Save your draft first">
              <Send aria-hidden="true" className="h-4 w-4" />
              {isPublished ? "Publish Changes" : "Publish Website"}
            </Button>
          ) : publishing?.publishStatus === "published" && !publishing.hasUnpublishedChanges && !publishing.hasServiceChanges ? (
            <Button disabled variant="outline" title="No changes to publish">
              <Check aria-hidden="true" className="h-4 w-4" />
              Published version is up to date
            </Button>
          ) : (
            <Button onClick={() => { setActionError(null); setConfirmPublish(true); }} disabled={working !== null || loadError !== null}>
              <Send aria-hidden="true" className="h-4 w-4" />
              {isPublished ? "Publish Changes" : "Publish Website"}
            </Button>
          )}
        </div>

        {/* Publish confirmation */}
        <Modal
          open={confirmPublish}
          onClose={() => { if (working !== "publish") setConfirmPublish(false); }}
          title={isPublished ? "Publish changes?" : "Publish website?"}
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirmPublish(false)} disabled={working === "publish"}>
                Cancel
              </Button>
              <Button loading={working === "publish"} onClick={handlePublish}>
                Confirm Publish
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <p>
              Publishing makes your website publicly accessible at{" "}
              <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-[0.8125rem]">{publicPath}</code>{" "}
              — anyone with the link can view it without signing in.
            </p>
            {isPublished ? (
              <p>
                This will replace the currently published version. The previous version is kept for
                record but visitors will see the new one.
              </p>
            ) : null}
          </div>
        </Modal>

        {/* Unpublish confirmation */}
        <Modal
          open={confirmUnpublish}
          onClose={() => { if (working !== "unpublish") setConfirmUnpublish(false); }}
          title="Unpublish website?"
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirmUnpublish(false)} disabled={working === "unpublish"}>
                Cancel
              </Button>
              <Button variant="destructive" loading={working === "unpublish"} onClick={handleUnpublish}>
                Confirm Unpublish
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <p>Visitors will no longer be able to access your public website.</p>
            <p className="text-sm text-muted-foreground">
              Your saved draft and the published version are retained — you can republish at any time.
              The web address stays reserved for your business.
            </p>
          </div>
        </Modal>
      </CardContent>
    </Card>
  );
}

export function PublishingPanelSkeleton() {
  return (
    <Card>
      <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading publishing status…
      </CardContent>
    </Card>
  );
}

export function PublishingLiveIndicator({ published }: { published: boolean }) {
  if (!published) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-success" aria-live="polite">
      <Radio aria-hidden="true" className="h-3 w-3" /> Live
    </span>
  );
}
