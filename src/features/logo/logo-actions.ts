"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { saveLogo } from "@/server/logo/logo-service";

export type LogoFormState = { error?: string; saved?: boolean } | null;

export async function saveLogoAction(
  projectId: string,
  _state: LogoFormState,
  formData: FormData,
): Promise<LogoFormState> {
  const user = await requireUser(`/app/projects/${projectId}/logo`);
  const value = (name: string) => String(formData.get(name) ?? "");
  const result = await saveLogo(getPrisma(), {
    userId: user.id,
    projectId,
    spec: {
      version: 1,
      name: value("name"),
      initials: value("initials"),
      shape: value("shape"),
      layout: value("layout"),
      font: value("font"),
      primary: value("primary"),
      secondary: value("secondary"),
    },
  });
  if (!result.ok) return { error: result.message };
  revalidatePath(`/app/projects/${projectId}/logo`);
  revalidatePath(`/app/projects/${projectId}/assets`);
  return { saved: true };
}
