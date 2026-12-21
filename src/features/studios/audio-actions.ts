"use server";

import { redirect } from "next/navigation";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import {
  dubRun,
  mixRun,
  musicRun,
  setVoiceAuthorization,
  voiceRun,
} from "@/server/studios/audio-studio-service";

const path = (projectId: string) => `/app/projects/${projectId}/studios/audio`;
const back = (projectId: string, message: string) =>
  redirect(`${path(projectId)}?message=${encodeURIComponent(message)}`);
const n = (formData: FormData, key: string, fallback: number) => {
  const value = Number(formData.get(key));
  return formData.get(key) !== "" && Number.isFinite(value) ? value : fallback;
};
const failed = (error: unknown) =>
  error instanceof Error ? error.message.split("\n")[0]! : "It failed.";

async function owner(projectId: string) {
  const user = await requireUser(path(projectId));
  return { userId: user.id, projectId };
}

export async function authorizeVoiceAction(
  projectId: string,
  formData: FormData,
) {
  const who = await owner(projectId);
  if (formData.get("withdraw")) {
    await setVoiceAuthorization(getPrisma(), who, null);
    back(
      projectId,
      "Authorisation withdrawn. The voice is refused from now on.",
    );
  }
  const grantedBy = String(formData.get("grantedBy") ?? "")
    .trim()
    .slice(0, 80);
  if (!grantedBy || formData.get("confirm") !== "on")
    back(projectId, "Say who authorises the voice and tick the confirmation.");
  await setVoiceAuthorization(getPrisma(), who, {
    grantedBy,
    scope:
      String(formData.get("scope") ?? "This project")
        .trim()
        .slice(0, 120) || "This project",
  });
  back(projectId, "Authorisation recorded.");
}

async function attempt(
  projectId: string,
  work: () => Promise<{ ok: boolean; message?: string }>,
  done: string,
) {
  let message = done;
  try {
    const result = await work();
    if (!result.ok) message = result.message ?? "It failed.";
  } catch (error) {
    message = failed(error);
  }
  back(projectId, message);
}

export async function voiceAction(projectId: string, formData: FormData) {
  const who = await owner(projectId);
  const text = String(formData.get("text") ?? "")
    .trim()
    .slice(0, 1000);
  if (!text) back(projectId, "Write something to say.");
  await attempt(
    projectId,
    () => voiceRun(getPrisma(), who, text),
    "Voice made. It is in Assets and below.",
  );
}

export async function musicAction(projectId: string, formData: FormData) {
  const who = await owner(projectId);
  await attempt(
    projectId,
    () =>
      musicRun(getPrisma(), who, {
        seconds: Math.min(60, Math.max(3, n(formData, "seconds", 15))),
        seed: Math.round(n(formData, "seed", 1)),
        ...(formData.get("tempo")
          ? { tempo: Math.min(160, Math.max(60, n(formData, "tempo", 100))) }
          : {}),
      }),
    "Track made.",
  );
}

export async function mixAction(projectId: string, formData: FormData) {
  const who = await owner(projectId);
  const at = String(formData.get("at") ?? "")
    .split(/[,\s]+/)
    .map(Number)
    .filter((v) => Number.isFinite(v) && v >= 0)
    .slice(0, 12);
  await attempt(
    projectId,
    () =>
      mixRun(getPrisma(), who, {
        musicId: String(formData.get("music") ?? ""),
        effectId: String(formData.get("effect") ?? ""),
        at: at.length ? at : [1],
        musicDb: n(formData, "musicDb", 0),
        effectDb: n(formData, "effectDb", 0),
      }),
    "Mixed.",
  );
}

export async function dubAction(projectId: string, formData: FormData) {
  const who = await owner(projectId);
  await attempt(
    projectId,
    () => dubRun(getPrisma(), who, String(formData.get("cues") ?? "")),
    "Subtitles and dub made.",
  );
}
