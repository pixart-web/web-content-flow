"use server";

import { revalidatePath } from "next/cache";

import { WordPressConnectionSchema } from "@/domain/wordpress/wordpress";
import { recordAudit } from "@/server/audit/audit-log";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import {
  currentUser,
  discoverApiBase,
  WordPressError,
} from "@/server/wordpress/wordpress-client";
import { requireProjectOwner } from "@/server/auth/authorization";
import {
  importFromWordPress,
  publishToWordPress,
  syncPublications,
} from "@/server/wordpress/wordpress-publish-service";
import {
  removeWordPressConnection,
  saveWordPressConnection,
} from "@/server/wordpress/wordpress-settings";

export type WordPressActionState = {
  ok: boolean;
  message: string;
  link?: string;
} | null;

const PUBLISHING_ROLES = ["administrator", "editor", "author"];

export async function connectWordPressAction(
  _previous: WordPressActionState,
  formData: FormData,
): Promise<WordPressActionState> {
  const user = await requireUser("/app/settings/wordpress");
  const parsed = WordPressConnectionSchema.safeParse(
    Object.fromEntries(formData),
  );
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the connection.",
    };
  try {
    const apiBase = await discoverApiBase(parsed.data.siteUrl);
    const wpUser = await currentUser({ ...parsed.data, apiBase });
    if (!wpUser.roles.some((role) => PUBLISHING_ROLES.includes(role)))
      return {
        ok: false,
        message:
          "This WordPress user cannot publish. Use an Author, Editor or Administrator account.",
      };
    await saveWordPressConnection(getPrisma(), user.id, {
      ...parsed.data,
      apiBase,
      userDisplayName: wpUser.name,
    });
    await recordAudit(getPrisma(), {
      userId: user.id,
      kind: "settings.wordpress",
      summary: `WordPress connected: ${parsed.data.siteUrl}`,
    });
    revalidatePath("/app/settings/wordpress");
    return { ok: true, message: `Connected as ${wpUser.name}.` };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof WordPressError
          ? error.message
          : "The connection could not be checked.",
    };
  }
}

export async function disconnectWordPressAction() {
  const user = await requireUser("/app/settings/wordpress");
  await removeWordPressConnection(getPrisma(), user.id);
  await recordAudit(getPrisma(), {
    userId: user.id,
    kind: "settings.wordpress",
    summary: "WordPress disconnected",
  });
  revalidatePath("/app/settings/wordpress");
}

export async function publishToWordPressAction(
  input: { itemId: string; path: string },
  _previous: WordPressActionState,
  formData: FormData,
): Promise<WordPressActionState> {
  const user = await requireUser(input.path);
  const raw = Object.fromEntries(formData) as Record<string, string>;
  // The browser sends local time without a zone; the form adds the offset.
  const result = await publishToWordPress(getPrisma(), {
    userId: user.id,
    itemId: input.itemId,
    request: {
      postType: raw.postType,
      mode: raw.mode,
      ...(raw.mode === "schedule" && raw.scheduledAt
        ? { scheduledAt: raw.scheduledAt }
        : {}),
      categories: raw.categories ?? "",
      tags: raw.tags ?? "",
      ...(raw.featuredAssetId ? { featuredAssetId: raw.featuredAssetId } : {}),
    },
  });
  revalidatePath(input.path);
  if (!result.ok) return { ok: false, message: result.error.message };
  const what =
    result.value.remoteStatus === "future"
      ? "Scheduled on WordPress."
      : result.value.remoteStatus === "publish"
        ? "Published on WordPress."
        : "Saved as a WordPress draft.";
  return { ok: true, message: what, link: result.value.link };
}

export async function syncWordPressAction(input: {
  itemId: string;
  path: string;
}): Promise<WordPressActionState> {
  const user = await requireUser(input.path);
  const result = await syncPublications(getPrisma(), {
    userId: user.id,
    itemId: input.itemId,
  });
  revalidatePath(input.path);
  if (!result.ok) return { ok: false, message: result.error.message };
  return {
    ok: true,
    message: result.value.changed
      ? `Updated ${result.value.changed} status(es) from WordPress.`
      : "Already up to date with WordPress.",
  };
}

export async function importWordPressAction(
  projectId: string,
  _previous: WordPressActionState,
  formData: FormData,
): Promise<WordPressActionState> {
  const { userId } = await requireProjectOwner(projectId);
  const postType = formData.get("postType") === "page" ? "page" : "post";
  const limit = Math.min(50, Math.max(1, Number(formData.get("limit")) || 20));
  const result = await importFromWordPress(getPrisma(), {
    userId,
    projectId,
    postType,
    limit,
  });
  revalidatePath(`/app/projects/${projectId}/knowledge`);
  if (!result.ok) return { ok: false, message: result.error.message };
  const { imported, duplicates, skipped } = result.value;
  return {
    ok: true,
    message: `Imported ${imported}. Already present: ${duplicates}. Skipped (too short): ${skipped}.`,
  };
}
