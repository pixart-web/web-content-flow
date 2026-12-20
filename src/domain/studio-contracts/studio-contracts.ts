import { z } from "zod";

// Shared contracts for the Studios (docs/technical/61, 62 and 63). Pure types
// and functions: nothing here touches the database, the file system or the
// network. AssetRef revisions are persisted by the asset revision service
// (D-2, src/server/assets/asset-revision-service.ts); jobs are persisted in
// GenerationJob and VideoRender behind the common job engine (fase 04).

const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

// An immutable reference to one revision of a library asset. `tenantId` is the
// owning account; access is checked again on every read (doc 61).
export const AssetRefSchema = z
  .object({
    tenantId: z.string().min(1),
    assetId: z.string().min(1),
    revision: z.number().int().positive(),
    sha256: Sha256Schema,
  })
  .strict();
export type AssetRef = z.infer<typeof AssetRefSchema>;

// Studio documents point at assets by a short local id ("a1"); the manifest
// pins each local id to one AssetRef, so exports use fixed revisions.
export const LocalAssetIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);

export const AssetManifestSchema = z.record(LocalAssetIdSchema, AssetRefSchema);
export type AssetManifest = z.infer<typeof AssetManifestSchema>;

// The external context of a Studio document: which tenant, project and
// document revision it is. Kept outside the document body (doc 62/63).
export const StudioContextSchema = z
  .object({
    tenantId: z.string().min(1),
    projectId: z.string().min(1),
    revision: z.number().int().positive(),
  })
  .strict();
export type StudioContext = z.infer<typeof StudioContextSchema>;

// Generic job contract. GenerationJob and VideoRender implement it in their
// own tables, and the common engine (src/server/jobs/job-engine.ts, decision
// D-8) maps both onto these statuses. VideoRender uses exactly these, with
// conditional writes and an idempotency key (fase 04).
export const jobStatuses = [
  "QUEUED",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
] as const;
export type JobStatus = (typeof jobStatuses)[number];

export const JobSchema = z
  .object({
    tenantId: z.string().min(1),
    projectId: z.string().min(1),
    kind: z.string().regex(/^[a-z][a-z0-9_.-]*$/),
    inputRevision: z.number().int().positive(),
    idempotencyKey: z.string().min(8).max(200),
    status: z.enum(jobStatuses),
    outputs: z.array(AssetRefSchema),
  })
  .strict();
export type Job = z.infer<typeof JobSchema>;

const transitions: Record<JobStatus, readonly JobStatus[]> = {
  QUEUED: ["RUNNING", "CANCELLED"],
  RUNNING: ["SUCCEEDED", "FAILED", "CANCELLED"],
  SUCCEEDED: [],
  FAILED: [],
  CANCELLED: [],
};

export function canTransition(from: JobStatus, to: JobStatus): boolean {
  return transitions[from].includes(to);
}

// Only complete results are published: outputs exist only on SUCCEEDED.
export function publishableOutputs(job: Job): AssetRef[] {
  return job.status === "SUCCEEDED" ? job.outputs : [];
}

// Idempotency keys are scoped per tenant so two clients never collide.
export function scopedIdempotencyKey(
  job: Pick<Job, "tenantId" | "idempotencyKey">,
): string {
  return `${job.tenantId}:${job.idempotencyKey}`;
}

export function canReadAsset(ref: AssetRef, tenantId: string): boolean {
  return ref.tenantId === tenantId;
}

// Opening a versioned Studio document. An unknown version is kept untouched
// (never rewritten) and reported as incompatible.
export type OpenResult<T> =
  | { status: "ok"; document: T }
  | { status: "unsupported_version"; version: unknown; raw: unknown }
  | { status: "invalid"; issues: string[]; raw: unknown };

export function openVersioned<T>(
  raw: unknown,
  supported: Readonly<Record<number, z.ZodType<T>>>,
): OpenResult<T> {
  const version =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as { schemaVersion?: unknown }).schemaVersion
      : undefined;
  const schema = typeof version === "number" ? supported[version] : undefined;
  if (!schema) return { status: "unsupported_version", version, raw };
  const parsed = schema.safeParse(raw);
  if (!parsed.success)
    return {
      status: "invalid",
      issues: parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      ),
      raw,
    };
  return { status: "ok", document: parsed.data };
}

// Export gate shared by the Studios: every local asset id the document uses
// must resolve in the manifest, to the document's own tenant.
export type ExportReadiness =
  | { ready: true; pinned: AssetRef[] }
  | { ready: false; missing: string[]; foreign: string[] };

export function exportReadiness(
  usedAssetIds: readonly string[],
  manifest: AssetManifest,
  tenantId: string,
): ExportReadiness {
  const unique = [...new Set(usedAssetIds)];
  const missing = unique.filter((id) => !manifest[id]);
  const foreign = unique.filter(
    (id) => manifest[id] && !canReadAsset(manifest[id], tenantId),
  );
  if (missing.length || foreign.length)
    return { ready: false, missing, foreign };
  return { ready: true, pinned: unique.map((id) => manifest[id]!) };
}
