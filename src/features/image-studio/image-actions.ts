"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import {
  adjustImageBatch,
  editImageWithMask,
  swapImageBackground,
  tryOnGarments,
  undoImageEdit,
} from "@/server/image/image-edit-service";
import { MaskOperationSchema, MaskShapeSchema } from "@/server/image/image-ops";

const num = (formData: FormData, name: string, fallback = 0) => {
  const value = Number(formData.get(name));
  return Number.isFinite(value) ? value : fallback;
};
const pct = (formData: FormData, name: string, fallback: number) =>
  Math.min(1, Math.max(0, num(formData, name, fallback * 100) / 100));

function back(projectId: string, assetId: string, message: string) {
  revalidatePath(`/app/projects/${projectId}/assets`, "layout");
  redirect(
    `/app/projects/${projectId}/assets/${assetId}?message=${encodeURIComponent(message)}`,
  );
}

export async function maskEditAction(
  projectId: string,
  assetId: string,
  formData: FormData,
) {
  const user = await requireUser(`/app/projects/${projectId}/assets`);
  const kind = formData.get("shape") === "rect" ? "rect" : "ellipse";
  const x = pct(formData, "x", 0.5);
  const y = pct(formData, "y", 0.5);
  const w = Math.max(0.01, pct(formData, "w", 0.3));
  const h = Math.max(0.01, pct(formData, "h", 0.3));
  const shape = MaskShapeSchema.safeParse(
    kind === "rect"
      ? {
          type: "rect",
          x: Math.max(0, x - w / 2),
          y: Math.max(0, y - h / 2),
          width: w,
          height: h,
        }
      : { type: "ellipse", cx: x, cy: y, rx: w / 2, ry: h / 2 },
  );
  const opType = String(formData.get("operation") ?? "blur");
  const operation = MaskOperationSchema.safeParse(
    opType === "fill"
      ? {
          type: "fill",
          colour: String(formData.get("colour") ?? "#000000").toUpperCase(),
        }
      : opType === "desaturate"
        ? { type: "desaturate" }
        : opType === "brighten"
          ? { type: "brighten", amount: num(formData, "amount", 20) / 100 }
          : { type: "blur", sigma: Math.max(0.3, num(formData, "amount", 8)) },
  );
  if (!shape.success || !operation.success)
    return back(projectId, assetId, "Check the mask and the edit.");
  const result = await editImageWithMask(getPrisma(), {
    userId: user.id,
    assetId,
    baseRevision: num(formData, "baseRevision"),
    shapes: [shape.data],
    invert: formData.get("invert") === "on",
    operation: operation.data,
  });
  back(
    projectId,
    assetId,
    result.ok
      ? `Saved as revision ${result.value.revision}.`
      : result.error.message,
  );
}

export async function undoEditAction(
  projectId: string,
  assetId: string,
  formData: FormData,
) {
  const user = await requireUser(`/app/projects/${projectId}/assets`);
  const result = await undoImageEdit(getPrisma(), {
    userId: user.id,
    assetId,
    baseRevision: num(formData, "baseRevision"),
  });
  back(
    projectId,
    assetId,
    result.ok
      ? `Undone: revision ${result.value.revision} is the earlier file.`
      : result.error.message,
  );
}

export async function adjustAction(
  projectId: string,
  assetId: string,
  formData: FormData,
) {
  const user = await requireUser(`/app/projects/${projectId}/assets`);
  const ids = formData.getAll("assetIds").map(String).filter(Boolean);
  const report = await adjustImageBatch(getPrisma(), {
    userId: user.id,
    assetIds: ids.length ? ids : [assetId],
    adjustments: {
      brightness: num(formData, "brightness") / 100,
      contrast: num(formData, "contrast") / 100,
      saturation: num(formData, "saturation") / 100,
      warmth: num(formData, "warmth") / 100,
    },
  });
  const done = report.filter((entry) => entry.ok).length;
  const intact = report.every((entry) => !entry.ok || entry.originalIntact);
  back(
    projectId,
    assetId,
    `${done} of ${report.length} adjusted. ${intact ? "Originals checked by hash: unchanged." : "An original file does not match its hash."}`,
  );
}

export async function backgroundAction(
  projectId: string,
  assetId: string,
  formData: FormData,
) {
  const user = await requireUser(`/app/projects/${projectId}/assets`);
  const result = await swapImageBackground(getPrisma(), {
    userId: user.id,
    assetId,
    baseRevision: num(formData, "baseRevision"),
    colour: String(formData.get("colour") ?? "#FFFFFF").toUpperCase(),
    tolerance: num(formData, "tolerance", 40),
  });
  back(
    projectId,
    assetId,
    result.ok
      ? `New background saved as revision ${result.value.revision}. Product area (${Math.round(result.value.productShare * 100)}% of the image) unchanged, checked pixel by pixel.`
      : result.error.message,
  );
}

export async function tryOnAction(
  projectId: string,
  assetId: string,
  formData: FormData,
) {
  const user = await requireUser(`/app/projects/${projectId}/assets`);
  const result = await tryOnGarments(getPrisma(), {
    userId: user.id,
    projectId,
    personAssetId: assetId,
    garmentAssetIds: formData.getAll("garments").map(String),
    box: {
      x: pct(formData, "x", 0.25),
      y: pct(formData, "y", 0.3),
      width: Math.max(0.05, pct(formData, "w", 0.5)),
      height: Math.max(0.05, pct(formData, "h", 0.4)),
    },
  });
  if (!result.ok) return back(projectId, assetId, result.message);
  const flagged = result.results.filter(
    (entry) => "needsReview" in entry && entry.needsReview,
  ).length;
  const made = result.results.filter((entry) => entry.ok).length;
  back(
    projectId,
    assetId,
    `${made} try-on image(s) added to Assets.${flagged ? ` ${flagged} marked “needs review” because the garment was stretched.` : ""}`,
  );
}
