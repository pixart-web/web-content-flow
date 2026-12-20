import "server-only";

import { readFile } from "node:fs/promises";

import type { PrismaClient } from "@/generated/prisma/client";
import { brandKitFromProfile } from "@/domain/graphic/brand-kit";
import { mediaPath } from "@/server/video/media-store";

// Fase 10: the kit of the current Brand Profile version, or of an older
// version for comparison before restoring it.
export async function loadBrandKit(
  prisma: PrismaClient,
  input: { userId: string; projectId: string; versionId?: string | null },
) {
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId: input.userId },
    select: {
      id: true,
      currentBrandProfileVersionId: true,
      brandProfile: {
        select: {
          versions: {
            orderBy: { versionNumber: "desc" },
            select: {
              id: true,
              versionNumber: true,
              snapshot: true,
              createdAt: true,
              source: true,
            },
          },
        },
      },
    },
  });
  if (!project) return null;
  const versions = project.brandProfile?.versions ?? [];
  const version =
    versions.find(
      (v) => v.id === (input.versionId ?? project.currentBrandProfileVersionId),
    ) ??
    versions.find((v) => v.id === project.currentBrandProfileVersionId) ??
    null;
  const logo = await prisma.asset.findFirst({
    where: { projectId: project.id, kind: "LOGO", mimeType: "image/svg+xml" },
    orderBy: { createdAt: "desc" },
    select: { storagePath: true },
  });
  const logoSvg = logo
    ? await readFile(mediaPath(logo.storagePath), "utf8").catch(() => null)
    : null;
  const snapshot = (version?.snapshot ?? {}) as Parameters<
    typeof brandKitFromProfile
  >[0] & {
    slogan?: string;
    keyMarketingMessages?: string[];
    primaryCallsToAction?: string[];
  };
  return {
    kit: brandKitFromProfile(snapshot, logoSvg),
    version,
    currentVersionId: project.currentBrandProfileVersionId,
    versions: versions.map(({ id, versionNumber, createdAt, source }) => ({
      id,
      versionNumber,
      createdAt,
      source,
    })),
    sample: {
      title:
        snapshot.keyMarketingMessages?.[0] ??
        snapshot.slogan ??
        "Your message here",
      body: snapshot.slogan,
      cta: snapshot.primaryCallsToAction?.[0]?.slice(0, 40),
    },
  };
}
