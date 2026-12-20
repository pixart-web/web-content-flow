import "server-only";

import { readFile } from "node:fs/promises";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  type LogoSpec,
  LogoSpecSchema,
  parseLogoSvg,
  renderLogoSvg,
} from "@/domain/logo/logo-spec";
import { saveAsset } from "@/server/assets/asset-service";
import { mediaPath } from "@/server/video/media-store";

import { checkLogoSvg } from "./logo-check";

export async function saveLogo(
  prisma: PrismaClient,
  input: { userId: string; projectId: string; spec: unknown },
) {
  const spec = LogoSpecSchema.safeParse(input.spec);
  if (!spec.success)
    return { ok: false as const, message: "Check the logo fields." };
  const svg = renderLogoSvg(spec.data);
  const check = await checkLogoSvg(svg);
  if (!check.ok) return { ok: false as const, message: check.issues.join(" ") };
  const slug = spec.data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const saved = await saveAsset(prisma, {
    userId: input.userId,
    projectId: input.projectId,
    fileName: `${slug || "logo"}-${spec.data.layout}.svg`,
    bytes: new TextEncoder().encode(svg),
    kind: "LOGO",
  });
  if (!saved.ok) return { ok: false as const, message: saved.error.message };
  return { ok: true as const, assetId: saved.value.id };
}

// Reopen the SVG logos of a project from disk, with their check.
export async function listProjectLogos(
  prisma: PrismaClient,
  input: { userId: string; projectId: string },
) {
  const assets = await prisma.asset.findMany({
    where: {
      projectId: input.projectId,
      project: { userId: input.userId },
      kind: "LOGO",
      mimeType: "image/svg+xml",
    },
    orderBy: { createdAt: "desc" },
    take: 12,
  });
  return Promise.all(
    assets.map(async (asset) => {
      const svg = await readFile(mediaPath(asset.storagePath), "utf8").catch(
        () => null,
      );
      if (svg === null)
        return { asset, spec: null, check: null, missing: true as const };
      const spec: LogoSpec | null = parseLogoSvg(svg);
      return {
        asset,
        spec,
        check: await checkLogoSvg(svg).catch(() => null),
        missing: false as const,
      };
    }),
  );
}
