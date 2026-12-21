import "server-only";

import type {
  PrismaClient,
  StudioDocumentKind,
} from "@/generated/prisma/client";
import type { brandKitFromProfile } from "@/domain/graphic/brand-kit";
import {
  type SiteBrief,
  sitePlanFromBrief,
} from "@/domain/site-plan/site-plan";
import type { AssetManifest } from "@/domain/studio-contracts/studio-contracts";
import {
  type Presentation,
  PresentationV1Schema,
  type Theme,
  ThemeV1Schema,
} from "@/domain/website-studio/theme";
import {
  type WebsiteDocument,
  websiteAssetIds,
  WebsiteDocumentV1Schema,
} from "@/domain/website-studio/website-document";
import { currentAssetRef } from "@/server/assets/asset-revision-service";
import { loadBrandKit } from "@/server/graphic/brand-kit-service";
import {
  createStudioDocument,
  listStudioRevisions,
  openStudioDocument,
  restoreStudioRevision,
  saveStudioRevision,
} from "@/server/studio/studio-document-service";

// Fase 30 (WS-A3): the visual editor's storage. A project's site is three
// versioned Studio documents from D-2: the page tree (WEBSITE), the theme
// (WEBSITE_THEME) and the presentation, with local colours and motion
// (WEBSITE_PRESENTATION). The editor uses the newest one of each kind.
// Images are referenced by their asset id, and each save pins them in the
// manifest to the asset's current revision.

type Owner = { userId: string; projectId: string };

type Opened<T> = { id: string; revision: number; body: T };

export type Site = {
  title: string;
  siteName: string;
  website: Opened<WebsiteDocument>;
  theme: Opened<Theme>;
  presentation: Opened<Presentation>;
  revisions: Array<{ revision: number; createdAt: Date }>;
};

async function newest(
  prisma: PrismaClient,
  owner: Owner,
  kind: StudioDocumentKind,
) {
  return prisma.studioDocument.findFirst({
    where: {
      projectId: owner.projectId,
      project: { userId: owner.userId },
      kind,
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
}

async function openKind<T>(
  prisma: PrismaClient,
  owner: Owner,
  kind: StudioDocumentKind,
  revision?: number,
): Promise<(Opened<T> & { title: string }) | null> {
  const doc = await newest(prisma, owner, kind);
  if (!doc) return null;
  const opened = await openStudioDocument(prisma, {
    userId: owner.userId,
    documentId: doc.id,
    ...(revision ? { revision } : {}),
  });
  if (!opened || opened.opened.status !== "ok") return null;
  return {
    id: opened.id,
    // Saves are based on the current revision, even when an older one is
    // shown: a save never silently rewinds the document.
    revision: opened.currentRevision,
    title: opened.title,
    body: opened.opened.document as T,
  };
}

/** The project's site, or null when none has been started. */
export async function openSite(
  prisma: PrismaClient,
  owner: Owner,
  input: { revision?: number } = {},
): Promise<Site | null> {
  const [website, theme, presentation] = await Promise.all([
    openKind<WebsiteDocument>(prisma, owner, "WEBSITE", input.revision),
    openKind<Theme>(prisma, owner, "WEBSITE_THEME"),
    openKind<Presentation>(prisma, owner, "WEBSITE_PRESENTATION"),
  ]);
  if (!website || !theme || !presentation) return null;
  const revisions =
    (await listStudioRevisions(prisma, owner.userId, website.id)) ?? [];
  return {
    title: website.title,
    siteName: website.title.replace(/ website$/, ""),
    website,
    theme,
    presentation,
    revisions: revisions.map(({ revision, createdAt }) => ({
      revision,
      createdAt,
    })),
  };
}

/** Theme tokens from the brand kit (fase 10): what pages inherit. */
export function themeFromKit(
  kit: ReturnType<typeof brandKitFromProfile>,
): Theme {
  return ThemeV1Schema.parse({
    schemaVersion: 1,
    revision: 1,
    colors: {
      primary: kit.primary.toLowerCase(),
      accent: kit.accent.toLowerCase(),
      background: kit.background.toLowerCase(),
      text: kit.text.toLowerCase(),
    },
    fonts: {
      heading: { family: kit.headingFont.name },
      body: { family: kit.bodyFont.name },
    },
  });
}

async function briefFor(
  prisma: PrismaClient,
  owner: Owner,
): Promise<SiteBrief | null> {
  const project = await prisma.project.findFirst({
    where: { id: owner.projectId, userId: owner.userId },
    select: { name: true, brief: { select: { data: true } } },
  });
  if (!project) return null;
  const data = (project.brief?.data ?? {}) as Record<
    string,
    Record<string, unknown> | undefined
  >;
  const text = (v: unknown, fallback: string) =>
    typeof v === "string" && v.trim() ? v : fallback;
  return {
    brandName: text(data.project?.brandName, project.name),
    productOrService: text(data.project?.productOrService, "What we offer"),
    valueProposition: text(data.audience?.valueProposition, ""),
    desiredCustomerAction: text(
      data.objective?.desiredCustomerAction,
      "Get in touch",
    ),
  };
}

/**
 * Starts the project's site from the site plan (fase 29) and the brand kit.
 * Refused when a site already exists, so a second click never forks it.
 */
export async function startSite(prisma: PrismaClient, owner: Owner) {
  if (await newest(prisma, owner, "WEBSITE"))
    return { ok: false as const, message: "This project already has a site." };
  const brief = await briefFor(prisma, owner);
  const brand = await loadBrandKit(prisma, owner);
  if (!brief || !brand)
    return { ok: false as const, message: "Project not found." };
  const { document } = sitePlanFromBrief(brief);
  const presentation: Presentation = {
    schemaVersion: 1,
    pages: {},
    motion: Object.fromEntries(
      document.pages.flatMap((page) =>
        page.sections.map((s) => [s.id, "rise" as const]),
      ),
    ),
  };
  const title = `${brief.brandName} website`;
  for (const [kind, body] of [
    ["WEBSITE_THEME", themeFromKit(brand.kit)],
    ["WEBSITE_PRESENTATION", presentation],
    ["WEBSITE", document],
  ] as const) {
    const made = await createStudioDocument(prisma, {
      ...owner,
      kind,
      title,
      body,
    });
    if (!made.ok) return { ok: false as const, message: made.error.message };
  }
  return { ok: true as const };
}

async function manifestFor(
  prisma: PrismaClient,
  userId: string,
  doc: WebsiteDocument,
) {
  const manifest: AssetManifest = {};
  for (const id of websiteAssetIds(doc)) {
    const ref = await currentAssetRef(prisma, userId, id);
    if (!ref) return { ok: false as const, missing: id };
    manifest[id] = ref;
  }
  return { ok: true as const, manifest };
}

export type SaveInput = {
  website: { id: string; baseRevision: number; body: unknown };
  presentation: { id: string; baseRevision: number; body: unknown };
};

export type SaveOutcome =
  | { ok: true; websiteRevision: number; presentationRevision: number }
  | { ok: false; message: string; conflict?: boolean };

/**
 * Saves the page tree and the presentation as new revisions. Each names the
 * revision the editor opened; if anyone saved since, nothing is written.
 */
export async function saveSite(
  prisma: PrismaClient,
  owner: Owner,
  input: SaveInput,
): Promise<SaveOutcome> {
  const website = WebsiteDocumentV1Schema.safeParse(input.website.body);
  if (!website.success)
    return {
      ok: false,
      message: website.error.issues[0]?.message ?? "The site is not valid.",
    };
  const presentation = PresentationV1Schema.safeParse(input.presentation.body);
  if (!presentation.success)
    return { ok: false, message: "The page styles are not valid." };
  const manifest = await manifestFor(prisma, owner.userId, website.data);
  if (!manifest.ok)
    return {
      ok: false,
      message: "An image in the site is no longer in this project's assets.",
    };
  // Check both bases first, so a stale editor writes neither document.
  const [currentWebsite, currentPresentation] = await Promise.all([
    openStudioDocument(prisma, {
      userId: owner.userId,
      documentId: input.website.id,
    }),
    openStudioDocument(prisma, {
      userId: owner.userId,
      documentId: input.presentation.id,
    }),
  ]);
  if (
    !currentWebsite ||
    !currentPresentation ||
    currentWebsite.kind !== "WEBSITE" ||
    currentPresentation.kind !== "WEBSITE_PRESENTATION"
  )
    return { ok: false, message: "Site not found." };
  const stale =
    currentWebsite.currentRevision !== input.website.baseRevision ||
    currentPresentation.currentRevision !== input.presentation.baseRevision;
  if (stale)
    return {
      ok: false,
      conflict: true,
      message:
        "Someone saved this site since you opened it. Reload to continue.",
    };
  const savedPresentation = await saveStudioRevision(prisma, {
    userId: owner.userId,
    documentId: input.presentation.id,
    baseRevision: input.presentation.baseRevision,
    body: presentation.data,
  });
  if (!savedPresentation.ok)
    return {
      ok: false,
      conflict: savedPresentation.error.code === "CONFLICT",
      message: savedPresentation.error.message,
    };
  const savedWebsite = await saveStudioRevision(prisma, {
    userId: owner.userId,
    documentId: input.website.id,
    baseRevision: input.website.baseRevision,
    body: website.data,
    manifest: manifest.manifest,
  });
  if (!savedWebsite.ok)
    return {
      ok: false,
      conflict: savedWebsite.error.code === "CONFLICT",
      message: savedWebsite.error.message,
    };
  return {
    ok: true,
    websiteRevision: savedWebsite.value.revision,
    presentationRevision: savedPresentation.value.revision,
  };
}

/** Restores an earlier revision of the page tree as the newest one. */
export async function restoreSite(
  prisma: PrismaClient,
  owner: Owner,
  input: { revision: number },
) {
  const site = await openSite(prisma, owner);
  if (!site) return { ok: false as const, message: "Site not found." };
  const restored = await restoreStudioRevision(prisma, {
    userId: owner.userId,
    documentId: site.website.id,
    revision: input.revision,
    baseRevision: site.website.revision,
  });
  return restored.ok
    ? { ok: true as const, revision: restored.value.revision }
    : { ok: false as const, message: restored.error.message };
}

/** Images of the project that a banner or gallery can use. */
export async function siteImages(prisma: PrismaClient, owner: Owner) {
  const assets = await prisma.asset.findMany({
    where: {
      projectId: owner.projectId,
      project: { userId: owner.userId },
      mimeType: { in: ["image/png", "image/jpeg", "image/webp", "image/gif"] },
    },
    orderBy: { createdAt: "desc" },
    take: 60,
    select: { id: true, fileName: true },
  });
  return assets.map((a) => ({
    id: a.id,
    name: a.fileName,
    url: `/app/media/assets/${a.id}`,
  }));
}
