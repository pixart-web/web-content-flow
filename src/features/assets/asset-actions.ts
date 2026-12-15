"use server";

import { readFile } from "node:fs/promises";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/components/shared/action-form";
import { requireUser } from "@/server/auth/require-user";
import { localAssist } from "@/server/ai/local-assist";
import {
  deleteAsset,
  findOwnedAsset,
  updateAsset,
} from "@/server/assets/asset-service";
import { getPrisma } from "@/server/db/prisma";
import { mediaPath } from "@/server/video/media-store";

export async function updateAssetAction(
  input: { assetId: string; projectId: string },
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser(`/app/projects/${input.projectId}/assets`);
  const result = await updateAsset(
    getPrisma(),
    user.id,
    input.assetId,
    Object.fromEntries(formData),
  );
  if (!result.ok) return { ok: false, message: result.error.message };
  revalidatePath(`/app/projects/${input.projectId}/assets`);
  return { ok: true, message: "Saved." };
}

export async function deleteAssetAction(input: {
  assetId: string;
  projectId: string;
}) {
  const user = await requireUser(`/app/projects/${input.projectId}/assets`);
  await deleteAsset(getPrisma(), user.id, input.assetId);
  revalidatePath(`/app/projects/${input.projectId}/assets`);
}

const VISION_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

/** Suggests ALT text with the local model when it is available; otherwise a
 * plain description from the file name. The owner reviews it before saving. */
export async function suggestAltTextAction(input: {
  assetId: string;
  projectId: string;
}): Promise<FormState> {
  const user = await requireUser(`/app/projects/${input.projectId}/assets`);
  const prisma = getPrisma();
  const asset = await findOwnedAsset(prisma, user.id, input.assetId);
  if (!asset) return { ok: false, message: "File not found." };
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: asset.projectId },
    select: { brandName: true, outputLanguage: true },
  });
  let suggestion: string | null = null;
  if (
    VISION_TYPES.includes(asset.mimeType) &&
    asset.byteSize <= 5 * 1024 * 1024
  ) {
    const bytes = await readFile(mediaPath(asset.storagePath)).catch(
      () => null,
    );
    if (bytes)
      suggestion = await localAssist({
        system:
          "You write ALT text for website images. One sentence, at most 125 characters, describing what is visible. No 'image of', no quotes, no claims about the product.",
        user: `Brand: ${project.brandName}. Language: ${project.outputLanguage}. File: ${asset.name}. Write the ALT text.`,
        images: [bytes.toString("base64")],
        maxTokens: 80,
      });
  }
  const text = (
    suggestion ??
    `${asset.kind === "LOGO" ? `${project.brandName} logo` : asset.name}`
  )
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 250);
  await prisma.asset.update({
    where: { id: asset.id },
    data: { altText: text },
  });
  revalidatePath(`/app/projects/${input.projectId}/assets`);
  return {
    ok: true,
    message: suggestion
      ? "ALT text suggested by the local model. Review it."
      : "ALT text filled from the file name. The local model is not available for images.",
  };
}
