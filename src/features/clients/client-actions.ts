"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { FormState } from "@/components/shared/action-form";
import { WebsiteUrlSchema } from "@/domain/clients/clients";
import { requireUser } from "@/server/auth/require-user";
import {
  assignProject,
  deleteClient,
  saveClient,
} from "@/server/clients/client-service";
import { getPrisma } from "@/server/db/prisma";

export async function createClientAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser("/app/clients");
  const result = await saveClient(
    getPrisma(),
    user.id,
    Object.fromEntries(formData),
  );
  if (!result.ok) return { ok: false, message: result.error.message };
  revalidatePath("/app/clients");
  return { ok: true, message: "Client created." };
}

export async function updateClientAction(
  clientId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser(`/app/clients/${clientId}`);
  const result = await saveClient(
    getPrisma(),
    user.id,
    Object.fromEntries(formData),
    clientId,
  );
  if (!result.ok) return { ok: false, message: result.error.message };
  revalidatePath(`/app/clients/${clientId}`);
  revalidatePath("/app/clients");
  return { ok: true, message: "Saved." };
}

export async function deleteClientAction(clientId: string) {
  const user = await requireUser(`/app/clients/${clientId}`);
  await deleteClient(getPrisma(), user.id, clientId);
  revalidatePath("/app/clients");
  revalidatePath("/app/projects");
  redirect("/app/clients");
}

export async function assignProjectAction(
  projectId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser(`/app/projects/${projectId}`);
  const clientId = String(formData.get("clientId") ?? "") || null;
  const website = WebsiteUrlSchema.safeParse(
    String(formData.get("websiteUrl") ?? ""),
  );
  if (!website.success)
    return {
      ok: false,
      message: website.error.issues[0]?.message ?? "Check the address.",
    };
  const ok = await assignProject(getPrisma(), user.id, {
    projectId,
    clientId,
    websiteUrl: website.data ?? null,
  });
  if (!ok) return { ok: false, message: "This client is not available." };
  revalidatePath(`/app/projects/${projectId}`);
  revalidatePath("/app/clients");
  revalidatePath("/app/projects");
  return { ok: true, message: "Saved." };
}
