"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";

import { getServerEnv } from "@/lib/env/server";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import {
  generateCharacterShots,
  saveCharacter,
} from "@/server/studios/character-studio";

const page = (projectId: string, query: Record<string, string>) =>
  `/app/projects/${projectId}/studios/characters?${new URLSearchParams(query)}`;
const lines = (value: FormDataEntryValue | null, max: number) =>
  String(value ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, max);

export async function saveCharacterAction(
  projectId: string,
  formData: FormData,
) {
  const user = await requireUser(page(projectId, {}));
  const name = String(formData.get("name") ?? "")
    .trim()
    .slice(0, 60);
  const traits = lines(formData.get("traits"), 8).map((t) => t.slice(0, 80));
  const palette = [1, 2, 3]
    .map((i) => String(formData.get(`colour${i}`) ?? ""))
    .filter((c) => /^#[0-9a-f]{6}$/i.test(c))
    .map((c) => c.toUpperCase());
  const shots = [1, 2, 3].map((i) => ({
    action: String(formData.get(`action${i}`) ?? "")
      .trim()
      .slice(0, 160),
    setting: String(formData.get(`setting${i}`) ?? "")
      .trim()
      .slice(0, 160),
  }));
  if (
    !name ||
    traits.length === 0 ||
    palette.length === 0 ||
    shots.some((s) => !s.action)
  )
    redirect(
      page(projectId, {
        message:
          "Give the character a name, at least one trait and colour, and an action for each shot.",
      }),
    );
  if (formData.get("original") !== "on")
    redirect(
      page(projectId, {
        message:
          "Confirm the character is original: not a real person or someone else's character.",
      }),
    );
  const seed =
    Number(formData.get("seed")) || Math.floor(Math.random() * 2 ** 31);
  const run = await saveCharacter(
    getPrisma(),
    { userId: user.id, projectId },
    {
      sheet: {
        id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name,
        traits,
        seed,
        palette,
        original: true,
      },
      shots,
    },
  );
  redirect(page(projectId, { run: run.id, message: "Character saved." }));
}

export async function generateShotsAction(projectId: string, runId: string) {
  const user = await requireUser(page(projectId, {}));
  const prisma = getPrisma();
  const baseUrl = getServerEnv().COMFYUI_BASE_URL;
  after(() =>
    generateCharacterShots(
      prisma,
      { userId: user.id, projectId },
      runId,
      baseUrl,
    ),
  );
  redirect(
    page(projectId, {
      message:
        "Generating three shots with FLUX.2 (about a minute). Reload to see them under the newest version.",
    }),
  );
}
