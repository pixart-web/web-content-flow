import "server-only";

import type {
  Prisma,
  PrismaClient,
  StudioDocumentKind,
} from "@/generated/prisma/client";
import {
  cinemaAssetIds,
  openCinemaDocument,
} from "@/domain/cinema/cinema-document";
import { TimelineV1Schema } from "@/domain/cinema/timeline";
import {
  type AssetManifest,
  AssetManifestSchema,
  type ExportReadiness,
  exportReadiness,
  type OpenResult,
  openVersioned,
} from "@/domain/studio-contracts/studio-contracts";
import {
  PresentationV1Schema,
  ThemeV1Schema,
} from "@/domain/website-studio/theme";
import {
  openWebsiteDocument,
  websiteAssetIds,
} from "@/domain/website-studio/website-document";
import type { Result } from "@/lib/result/result";
import { resolveAssetRef } from "@/server/assets/asset-revision-service";
import { isUniqueViolation } from "@/server/services/job-idempotency";

// D-2 (docs 61, 62 and 63): versioned Studio documents. Each save appends a
// revision with the document body and the manifest that pins its assets; a
// revision is never rewritten. Saves name the revision they were based on,
// so two editors cannot silently overwrite each other. The tenant is the
// owning account (User) and access is checked on every call.

type StudioError = {
  code: "NOT_FOUND" | "VALIDATION" | "CONFLICT";
  message: string;
  issues?: string[];
};

type Kind = StudioDocumentKind;

type KindSpec = {
  open: (raw: unknown) => OpenResult<unknown>;
  assetIds: (doc: never) => string[];
};

const specs: Record<Kind, KindSpec> = {
  CINEMA: { open: openCinemaDocument, assetIds: cinemaAssetIds },
  CINEMA_TIMELINE: {
    open: (raw) => openVersioned(raw, { 1: TimelineV1Schema }),
    assetIds: (doc: { tracks: Array<{ items: Array<{ asset: string }> }> }) => [
      ...new Set(doc.tracks.flatMap((t) => t.items.map((i) => i.asset))),
    ],
  },
  WEBSITE: { open: openWebsiteDocument, assetIds: websiteAssetIds },
  WEBSITE_THEME: {
    open: (raw) => openVersioned(raw, { 1: ThemeV1Schema }),
    assetIds: (doc: { fonts: Record<string, { asset?: string }> }) =>
      Object.values(doc.fonts).flatMap((f) => (f.asset ? [f.asset] : [])),
  },
  WEBSITE_PRESENTATION: {
    open: (raw) => openVersioned(raw, { 1: PresentationV1Schema }),
    assetIds: () => [],
  },
};

function validateBody(
  kind: Kind,
  body: unknown,
): Result<{ document: unknown; schemaVersion: number }, StudioError> {
  const opened = specs[kind].open(body);
  if (opened.status === "ok")
    return {
      ok: true,
      value: {
        document: opened.document,
        schemaVersion: (opened.document as { schemaVersion: number })
          .schemaVersion,
      },
    };
  return {
    ok: false,
    error: {
      code: "VALIDATION",
      message:
        opened.status === "unsupported_version"
          ? "This document version is not supported."
          : "The document is not valid.",
      ...(opened.status === "invalid" ? { issues: opened.issues } : {}),
    },
  };
}

// Every asset the manifest pins must be one of the user's own revisions.
// Assets the document uses but the manifest lacks are allowed while editing;
// they only block export (see openStudioDocument).
async function validateManifest(
  prisma: PrismaClient,
  userId: string,
  manifest: unknown,
): Promise<Result<AssetManifest, StudioError>> {
  const parsed = AssetManifestSchema.safeParse(manifest ?? {});
  if (!parsed.success)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "The asset manifest is not valid.",
      },
    };
  const bad: string[] = [];
  for (const [localId, ref] of Object.entries(parsed.data))
    if (!(await resolveAssetRef(prisma, userId, ref))) bad.push(localId);
  if (bad.length)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Some assets are not available to this account.",
        issues: bad.map((id) => `manifest.${id}: not found for this account`),
      },
    };
  return { ok: true, value: parsed.data };
}

export async function createStudioDocument(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    kind: Kind;
    title: string;
    body: unknown;
    manifest?: unknown;
  },
): Promise<Result<{ id: string; revision: number }, StudioError>> {
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId: input.userId },
    select: { id: true },
  });
  if (!project)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "Project not found." },
    };
  const title = input.title.trim().slice(0, 160);
  if (!title)
    return {
      ok: false,
      error: { code: "VALIDATION", message: "Give the document a title." },
    };
  const body = validateBody(input.kind, input.body);
  if (!body.ok) return body;
  const manifest = await validateManifest(prisma, input.userId, input.manifest);
  if (!manifest.ok) return manifest;
  const doc = await prisma.studioDocument.create({
    data: {
      projectId: project.id,
      kind: input.kind,
      title,
      currentRevision: 1,
      revisions: {
        create: {
          revision: 1,
          schemaVersion: body.value.schemaVersion,
          body: body.value.document as Prisma.InputJsonValue,
          manifest: manifest.value as Prisma.InputJsonValue,
          actorUserId: input.userId,
        },
      },
    },
  });
  return { ok: true, value: { id: doc.id, revision: 1 } };
}

async function ownedDocument(prisma: PrismaClient, userId: string, id: string) {
  return prisma.studioDocument.findFirst({
    where: { id, project: { userId } },
  });
}

/**
 * Saves a new revision. `baseRevision` is the revision the editor opened;
 * if someone saved since, the save is refused with CONFLICT.
 */
export async function saveStudioRevision(
  prisma: PrismaClient,
  input: {
    userId: string;
    documentId: string;
    baseRevision: number;
    body: unknown;
    manifest?: unknown;
  },
): Promise<Result<{ revision: number }, StudioError>> {
  const doc = await ownedDocument(prisma, input.userId, input.documentId);
  if (!doc)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "Document not found." },
    };
  const body = validateBody(doc.kind, input.body);
  if (!body.ok) return body;
  const manifest = await validateManifest(prisma, input.userId, input.manifest);
  if (!manifest.ok) return manifest;
  return appendDocumentRevision(prisma, {
    documentId: doc.id,
    baseRevision: input.baseRevision,
    userId: input.userId,
    schemaVersion: body.value.schemaVersion,
    body: body.value.document,
    manifest: manifest.value,
  });
}

const conflict: Result<never, StudioError> = {
  ok: false,
  error: {
    code: "CONFLICT",
    message: "This document changed since you opened it. Reload to continue.",
  },
};

async function appendDocumentRevision(
  prisma: PrismaClient,
  input: {
    documentId: string;
    baseRevision: number;
    userId: string;
    schemaVersion: number;
    body: unknown;
    manifest: AssetManifest;
  },
): Promise<Result<{ revision: number }, StudioError>> {
  const revision = input.baseRevision + 1;
  try {
    return await prisma.$transaction(async (tx) => {
      // Moves the pointer only if nobody saved since baseRevision.
      const moved = await tx.studioDocument.updateMany({
        where: { id: input.documentId, currentRevision: input.baseRevision },
        data: { currentRevision: revision },
      });
      if (moved.count !== 1) return conflict;
      await tx.studioDocumentRevision.create({
        data: {
          documentId: input.documentId,
          revision,
          schemaVersion: input.schemaVersion,
          body: input.body as Prisma.InputJsonValue,
          manifest: input.manifest as Prisma.InputJsonValue,
          actorUserId: input.userId,
        },
      });
      return { ok: true as const, value: { revision } };
    });
  } catch (error: unknown) {
    if (isUniqueViolation(error)) return conflict;
    throw error;
  }
}

export type OpenedStudioDocument = {
  id: string;
  kind: Kind;
  title: string;
  revision: number;
  currentRevision: number;
  // Unknown versions and invalid stored bodies are returned untouched.
  opened: OpenResult<unknown>;
  manifest: AssetManifest;
  readiness: ExportReadiness;
};

/**
 * Opens a revision (the current one by default). Export readiness is checked
 * again now: an asset that was deleted or is no longer the user's counts as
 * missing, even if the manifest still names it.
 */
export async function openStudioDocument(
  prisma: PrismaClient,
  input: { userId: string; documentId: string; revision?: number },
): Promise<OpenedStudioDocument | null> {
  const doc = await ownedDocument(prisma, input.userId, input.documentId);
  if (!doc) return null;
  const stored = await prisma.studioDocumentRevision.findUnique({
    where: {
      documentId_revision: {
        documentId: doc.id,
        revision: input.revision ?? doc.currentRevision,
      },
    },
  });
  if (!stored) return null;
  const opened = specs[doc.kind].open(stored.body);
  const parsedManifest = AssetManifestSchema.safeParse(stored.manifest);
  const manifest: AssetManifest = parsedManifest.success
    ? parsedManifest.data
    : {};
  const live: AssetManifest = {};
  for (const [localId, ref] of Object.entries(manifest))
    if (await resolveAssetRef(prisma, input.userId, ref)) live[localId] = ref;
  const used =
    opened.status === "ok"
      ? specs[doc.kind].assetIds(opened.document as never)
      : [];
  return {
    id: doc.id,
    kind: doc.kind,
    title: doc.title,
    revision: stored.revision,
    currentRevision: doc.currentRevision,
    opened,
    manifest,
    readiness: exportReadiness(used, live, input.userId),
  };
}

export async function listStudioRevisions(
  prisma: PrismaClient,
  userId: string,
  documentId: string,
) {
  const doc = await ownedDocument(prisma, userId, documentId);
  if (!doc) return null;
  return prisma.studioDocumentRevision.findMany({
    where: { documentId },
    orderBy: { revision: "desc" },
    select: {
      revision: true,
      schemaVersion: true,
      actorUserId: true,
      createdAt: true,
    },
  });
}

/** Restores an earlier revision by appending a copy of it as the newest. */
export async function restoreStudioRevision(
  prisma: PrismaClient,
  input: {
    userId: string;
    documentId: string;
    revision: number;
    baseRevision: number;
  },
): Promise<Result<{ revision: number }, StudioError>> {
  const doc = await ownedDocument(prisma, input.userId, input.documentId);
  if (!doc)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "Document not found." },
    };
  const source = await prisma.studioDocumentRevision.findUnique({
    where: {
      documentId_revision: { documentId: doc.id, revision: input.revision },
    },
  });
  if (!source)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "Revision not found." },
    };
  const manifest = AssetManifestSchema.safeParse(source.manifest);
  return appendDocumentRevision(prisma, {
    documentId: doc.id,
    baseRevision: input.baseRevision,
    userId: input.userId,
    schemaVersion: source.schemaVersion,
    body: source.body,
    manifest: manifest.success ? manifest.data : {},
  });
}
