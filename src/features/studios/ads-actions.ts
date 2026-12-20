"use server";

import { redirect } from "next/navigation";

import { AD_FORMATS, buildAdCampaign } from "@/domain/ads/ad-campaign";
import { saveAsset } from "@/server/assets/asset-service";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { loadBrandKit } from "@/server/graphic/brand-kit-service";
import { recordRun } from "@/server/studios/studio-runs";

// Exports only when every chosen format passes; checked again here.
export async function exportAdsAction(projectId: string, formData: FormData) {
  const user = await requireUser(`/app/projects/${projectId}/studios/ads`);
  const content = {
    title: String(formData.get("title") ?? "").trim(),
    body: String(formData.get("body") ?? "").trim() || undefined,
    cta: String(formData.get("cta") ?? "").trim() || undefined,
  } as { title: string; body?: string; cta?: string };
  const ids = formData
    .getAll("format")
    .map(String)
    .filter((id): id is keyof typeof AD_FORMATS => id in AD_FORMATS);
  const query = new URLSearchParams([
    ["title", content.title],
    ["body", content.body ?? ""],
    ["cta", content.cta ?? ""],
    ...ids.map((id) => ["format", id] as [string, string]),
  ]);
  const loaded = await loadBrandKit(getPrisma(), {
    userId: user.id,
    projectId,
  });
  if (!loaded || !content.title || ids.length < 1) {
    query.set("message", "Write a title and pick at least one format.");
    redirect(`/app/projects/${projectId}/studios/ads?${query}`);
  }
  const campaign = buildAdCampaign(
    content,
    loaded!.kit,
    ids.map((id) => AD_FORMATS[id]),
  );
  if (!campaign.exportable) {
    query.set("message", "Export blocked: fix the formats marked below first.");
    redirect(`/app/projects/${projectId}/studios/ads?${query}`);
  }
  const saved: string[] = [];
  for (const result of campaign.results) {
    const asset = await saveAsset(getPrisma(), {
      userId: user.id,
      projectId,
      fileName: `ad-${result.format.id}.svg`,
      bytes: new TextEncoder().encode(result.svg!),
      kind: "IMAGE",
    });
    if (asset.ok) saved.push(asset.value.id);
  }
  await recordRun(getPrisma(), {
    userId: user.id,
    projectId,
    tool: "ads",
    summary: `Ad campaign exported: ${content.title}`,
    metadata: { content, formats: ids, assets: saved },
  });
  query.set("message", `Exported ${saved.length} format(s) to Assets.`);
  redirect(`/app/projects/${projectId}/studios/ads?${query}`);
}
