"use server";

import { redirect } from "next/navigation";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { assembleRun, maskRun, titleRun } from "@/server/studios/cinema-studio";

const back = (projectId: string, message: string) =>
  redirect(
    `/app/projects/${projectId}/studios/cinema?message=${encodeURIComponent(message)}`,
  );
const n = (formData: FormData, key: string, fallback: number) => {
  const value = Number(formData.get(key));
  return Number.isFinite(value) && formData.get(key) !== "" ? value : fallback;
};
const pct = (formData: FormData, key: string, fallback: number) =>
  Math.min(1, Math.max(0, n(formData, key, fallback * 100) / 100));
const failed = (error: unknown) =>
  error instanceof Error ? error.message.split("\n")[0]! : "The render failed.";

export async function assembleAction(projectId: string, formData: FormData) {
  const user = await requireUser(`/app/projects/${projectId}/studios/cinema`);
  const owner = { userId: user.id, projectId };
  let message = "Assembled. The checks are below.";
  try {
    const result = await assembleRun(getPrisma(), owner, {
      clips: [1, 2, 3].map((i) => String(formData.get(`clip${i}`) ?? "")),
      seconds: [1, 2, 3].map((i) => n(formData, `seconds${i}`, 1.5)),
      ...(formData.get("audio")
        ? { audioId: String(formData.get("audio")) }
        : {}),
    });
    if (!result.ok) message = result.message;
  } catch (error) {
    message = failed(error);
  }
  back(projectId, message);
}

export async function maskAction(projectId: string, formData: FormData) {
  const user = await requireUser(`/app/projects/${projectId}/studios/cinema`);
  let message = "Mask applied. The checks are below.";
  try {
    const colour = /^#[0-9a-f]{6}$/i.test(String(formData.get("colour")))
      ? String(formData.get("colour"))
      : "#FF00FF";
    const result = await maskRun(
      getPrisma(),
      { userId: user.id, projectId },
      {
        ...(formData.get("video")
          ? { videoId: String(formData.get("video")) }
          : {}),
        from: [pct(formData, "fromX", 0.2), pct(formData, "fromY", 0.5)],
        to: [pct(formData, "toX", 0.8), pct(formData, "toY", 0.5)],
        radius: Math.min(0.45, Math.max(0.03, pct(formData, "radius", 0.15))),
        colour,
      },
    );
    if (!result.ok) message = result.message;
  } catch (error) {
    message = failed(error);
  }
  back(projectId, message);
}

export async function titleAction(projectId: string, formData: FormData) {
  const user = await requireUser(`/app/projects/${projectId}/studios/cinema`);
  let message = "Title rendered. The checks are below.";
  try {
    const text =
      String(formData.get("text") ?? "")
        .trim()
        .slice(0, 24) || "WCF";
    const keys = [0, 1, 2].map((i) => ({
      frame: Math.round(
        Math.min(150, Math.max(0, n(formData, `f${i}`, [0, 24, 49][i]!))),
      ),
      x: pct(formData, `x${i}`, [0.35, 0.5, 0.65][i]!),
      y: pct(formData, `y${i}`, [0.5, 0.4, 0.5][i]!),
      scale: Math.min(
        2,
        Math.max(0.4, n(formData, `s${i}`, [0.7, 0.85, 1][i]!)),
      ),
    }));
    if (new Set(keys.map((k) => k.frame)).size < 3)
      message = "Use three different frames.";
    else {
      const result = await titleRun(
        getPrisma(),
        { userId: user.id, projectId },
        { text, keys },
      );
      if (!result.ok) message = result.message;
    }
  } catch (error) {
    message = failed(error);
  }
  back(projectId, message);
}
