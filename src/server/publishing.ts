import "server-only";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireBusinessMembership } from "@/server/business";
import {
  saveWebsiteConfiguration,
  getWebsiteConfiguration,
  websiteConfigSchema,
  WebsiteConfigError,
} from "@/server/website";
import type { WebsiteConfiguration } from "@/types/website";
import type { PublishedServiceSnapshot } from "@/types/services";

/**
 * Publishing service (Phase 7).
 *
 * Draft/published separation:
 *   - Draft: businesses/{id}/website/configuration (Phase 6, editable).
 *   - Published snapshot: businesses/{id}/website/versions/{versionId}
 *     (immutable once created).
 *   - Pointer + metadata live on the configuration document
 *     (publishedVersionId, publishedAt, publishedBy, publishStatus).
 *
 * Publish is atomic via a Firestore transaction: the snapshot is created and
 * the pointer updated together, so the public site can never see a pointer
 * to a missing snapshot. Public rendering reads ONLY snapshots via slug.
 */

export type PublishStatus = "unpublished" | "published";

export interface PublishingMetadata {
  publishStatus: PublishStatus;
  publishedVersionId: string | null;
  publishedAt: number | null;
  publishedBy: string | null;
  /** True when the draft differs from the currently published snapshot. */
  hasUnpublishedChanges: boolean;
  /** True when services changed (created/edited/status/order) after the last publish. */
  hasServiceChanges: boolean;
}

export interface PublishedVersion {
  versionId: string;
  businessId: string;
  templateId: string;
  configuration: WebsiteConfiguration;
  /** ACTIVE services (with frozen form definitions) as of publish time. */
  services: PublishedServiceSnapshot[];
  publishedAt: number;
  publishedBy: string;
}

interface ConfigWithPublishing extends WebsiteConfiguration {
  publishStatus?: PublishStatus;
  publishedVersionId?: string | null;
  publishedAt?: number | null;
  publishedBy?: string | null;
  /**
   * Max service updatedAt captured at publish time. Null/absent on configs
   * published before Phase 8 service tracking — treated as "services never
   * snapshotted", so any existing service counts as a change.
   */
  servicesPublishedAt?: number | null;
}

function configRef(businessId: string) {
  return getAdminDb().collection("businesses").doc(businessId).collection("website").doc("configuration");
}
function versionsRef(businessId: string) {
  return getAdminDb().collection("businesses").doc(businessId).collection("website").doc("configuration")
    .collection("versions");
}

function servicesRef(businessId: string) {
  return getAdminDb().collection("businesses").doc(businessId).collection("services");
}

function normalizeConfig(raw: Record<string, unknown>): WebsiteConfiguration {
  // The stored config passes the same server schema used for saving; treat as trusted.
  return raw as unknown as WebsiteConfiguration;
}

/** Owner-facing publishing status incl. draft/published comparison. */
export async function getPublishingStatus(
  ownerUid: string,
  businessId: string
): Promise<{ config: WebsiteConfiguration | null; publishing: PublishingMetadata }> {
  await requireBusinessMembership(ownerUid, businessId, false);
  const doc = await configRef(businessId).get();
  if (!doc.exists) {
    return {
      config: null,
      publishing: { publishStatus: "unpublished", publishedVersionId: null, publishedAt: null, publishedBy: null, hasUnpublishedChanges: false, hasServiceChanges: false },
    };
  }
  const cfg = doc.data() as ConfigWithPublishing;
  const hasUnpublishedChanges =
    cfg.publishStatus === "published" && cfg.publishedAt != null && cfg.updatedAt > cfg.publishedAt;

  // Service change detection: any service updatedAt newer than the marker
  // recorded at publish time means the published snapshot is stale. Missing
  // marker (pre-Phase 8 publishes) means services were never snapshotted.
  let hasServiceChanges = false;
  if (cfg.publishStatus === "published") {
    const servicesSnapshot = await servicesRef(businessId).get();
    if (!servicesSnapshot.empty) {
      if (cfg.servicesPublishedAt == null) {
        hasServiceChanges = true;
      } else {
        hasServiceChanges = servicesSnapshot.docs.some(
          (svc) => (svc.data() as { updatedAt?: number }).updatedAt != null &&
            (svc.data() as { updatedAt?: number }).updatedAt! > cfg.servicesPublishedAt!
        );
      }
    }
  }

  return {
    config: normalizeConfig(cfg as unknown as Record<string, unknown>),
    publishing: {
      publishStatus: cfg.publishStatus === "published" ? "published" : "unpublished",
      publishedVersionId: cfg.publishedVersionId ?? null,
      publishedAt: cfg.publishedAt ?? null,
      publishedBy: cfg.publishedBy ?? null,
      hasUnpublishedChanges,
      hasServiceChanges,
    },
  };
}

export class PublishError extends Error {
  constructor(
    message: string,
    public readonly status: number = 400
  ) {
    super(message);
  }
}

/**
 * Publish the CURRENT SAVED DRAFT as a new immutable snapshot.
 * The client never submits content — the server reads its own stored draft,
 * re-validates it against the schema, snapshots it, then moves the pointer
 * atomically. Failure at any point leaves the previous live version intact.
 */
export async function publishWebsite(
  ownerUid: string,
  businessId: string
): Promise<{ versionId: string; publishedAt: number }> {
  const { business } = await requireBusinessMembership(ownerUid, businessId); // active only
  void business;

  const doc = await configRef(businessId).get();
  if (!doc.exists) {
    throw new PublishError("Select a template and save the draft before publishing.", 409);
  }
  const stored = doc.data() as ConfigWithPublishing;
  if (!stored.templateId) {
    throw new PublishError("Select a template before publishing.", 409);
  }
  if (!stored.lastSavedAt) {
    throw new PublishError("Save the draft before publishing.", 409);
  }

  // Re-validate the stored draft through the authoritative schema.
  const parsed = websiteConfigSchema.safeParse(stored);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new PublishError(
      `The draft has invalid content and cannot be published: ${first?.path.join(".") ?? "form"} — ${first?.message ?? "validation failed"}`,
      400
    );
  }

  const db = getAdminDb();
  const now = Date.now();
  const snapshot: Omit<PublishedVersion, "versionId"> = {
    businessId,
    templateId: stored.templateId,
    configuration: normalizeConfig(stored as unknown as Record<string, unknown>),
    services: [], // populated inside the transaction below
    publishedAt: now,
    publishedBy: ownerUid,
  };

  const versionId = await db.runTransaction(async (transaction) => {
    const fresh = await transaction.get(configRef(businessId));
    if (!fresh.exists) throw new PublishError("Website configuration was removed. Save a draft first.", 409);

    // Snapshot the ACTIVE services (with their current form definitions AND
    // pricing configs) in the SAME transaction that moves the website
    // pointer, so service/pricing edits after publish can never silently
    // change the live website.
    const servicesSnapshot = await transaction.get(servicesRef(businessId));
    const activeServiceDocs = servicesSnapshot.docs
      .filter((doc) => (doc.data() as { status?: string }).status === "active")
      .sort((a, b) => {
        const da = a.data() as { sortOrder?: number };
        const db_ = b.data() as { sortOrder?: number };
        return (da.sortOrder ?? 0) - (db_.sortOrder ?? 0);
      });

    // Fetch each active service's ACTIVE pricing version doc (inside the tx)
    // so the published price is frozen at this moment.
    const pricingDocs = await Promise.all(
      activeServiceDocs.map((doc) => {
        const data = doc.data() as { pricingVersionId?: string | null };
        if (!data.pricingVersionId) return Promise.resolve(null);
        return transaction.get(
          servicesRef(businessId).doc(doc.id).collection("pricingVersions").doc(data.pricingVersionId)
        ).then((snap) => (snap.exists ? (snap.data() as { config?: { mode?: string; currency?: string; fixedAmount?: number } }) : null));
      })
    );

    const serviceSnapshots: PublishedServiceSnapshot[] = activeServiceDocs.map((doc, i) => {
      const svc = doc.data() as Omit<PublishedServiceSnapshot, "serviceId" | "publishedAt"> & { status?: string };
      const snap: PublishedServiceSnapshot = {
        serviceId: doc.id,
        name: svc.name,
        description: svc.description,
        sortOrder: svc.sortOrder,
        formFields: svc.formFields ?? [],
        formVersionId: svc.formVersionId ?? null,
        publishedAt: now,
        pricing: null,
      };
      // Optional form metadata: only set when present (Firestore rejects undefined).
      if (svc.formTitle) snap.formTitle = svc.formTitle;
      if (svc.formDescription) snap.formDescription = svc.formDescription;
      if (svc.formSubmitLabel) snap.formSubmitLabel = svc.formSubmitLabel;
      // Frozen pricing (Phase 9): snapshot the active pricing version's
      // display-relevant fields. Draft pricing edits stay invisible until
      // the next explicit publish.
      const pricingDoc = pricingDocs[i];
      if (pricingDoc?.config && typeof pricingDoc.config.mode === "string") {
        const mode = pricingDoc.config.mode as "fixed" | "starting" | "dynamic" | "quote";
        snap.pricing = {
          mode,
          currency: typeof pricingDoc.config.currency === "string" ? pricingDoc.config.currency : "MYR",
          pricingVersionId: (doc.data() as { pricingVersionId?: string | null }).pricingVersionId ?? null,
        };
        if (typeof pricingDoc.config.fixedAmount === "number") {
          snap.pricing!.fixedAmount = pricingDoc.config.fixedAmount;
        }
      }
      return snap;
    });

    const versionRef = versionsRef(businessId).doc();
    transaction.set(versionRef, { ...snapshot, services: serviceSnapshots, versionId: versionRef.id });
    transaction.update(configRef(businessId), {
      publishStatus: "published" as PublishStatus,
      publishedVersionId: versionRef.id,
      publishedAt: now,
      publishedBy: ownerUid,
      // Marker for service change detection: any service edited after this
      // moment (updatedAt > marker) flags the snapshot as stale.
      servicesPublishedAt: now,
      updatedAt: now,
    });
    return versionRef.id;
  });

  return { versionId, publishedAt: now };
}

/**
 * Unpublish: flip the status off, keep the snapshot, slug and draft intact.
 * Public route stops resolving; republishing later uses the current draft.
 */
export async function unpublishWebsite(ownerUid: string, businessId: string): Promise<void> {
  await requireBusinessMembership(ownerUid, businessId); // active only
  const doc = await configRef(businessId).get();
  if (!doc.exists || (doc.data() as ConfigWithPublishing).publishStatus !== "published") {
    throw new PublishError("This website is not currently published.", 409);
  }
  await configRef(businessId).update({ publishStatus: "unpublished" as PublishStatus, updatedAt: Date.now() });
}

/* ── Public (no-auth) access path ─────────────────────────────── */

export interface PublicWebsite {
  configuration: WebsiteConfiguration;
  /** ACTIVE services as of publish time (frozen form definitions included). */
  services: PublishedServiceSnapshot[];
  versionId: string;
  publishedAt: number;
}

/**
 * Resolve a public website by slug. Returns null for: unknown slug,
 * soft-deleted business, never-published, currently unpublished, or missing
 * snapshot — indistinguishable "not available" so existence is not leaked.
 */
export async function getPublicWebsiteBySlug(slug: string): Promise<PublicWebsite | null> {
  const clean = slug.toLowerCase().trim();
  if (!/^[a-z0-9-]{3,48}$/.test(clean)) return null;

  const db = getAdminDb();
  const slugDoc = await db.collection("businessSlugs").doc(clean).get();
  if (!slugDoc.exists) return null;
  const { businessId } = slugDoc.data() as { businessId: string };

  const businessDoc = await db.collection("businesses").doc(businessId).get();
  if (!businessDoc.exists) return null;
  if ((businessDoc.data() as { status?: string }).status !== "active") return null;

  const cfgDoc = await configRef(businessId).get();
  if (!cfgDoc.exists) return null;
  const cfg = cfgDoc.data() as ConfigWithPublishing;
  if (cfg.publishStatus !== "published" || !cfg.publishedVersionId) return null;

  const versionDoc = await versionsRef(businessId).doc(cfg.publishedVersionId).get();
  if (!versionDoc.exists) return null;
  const version = versionDoc.data() as PublishedVersion;
  if (!version?.configuration?.templateId) return null;

  return {
    configuration: version.configuration,
    // Pre-Phase 8 snapshots have no services array — treat as empty.
    services: version.services ?? [],
    versionId: version.versionId,
    publishedAt: version.publishedAt,
  };
}

/** Re-export for the owner UI to compare/save drafts pre-publish. */
export { saveWebsiteConfiguration, getWebsiteConfiguration, WebsiteConfigError };
