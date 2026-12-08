import {
  deleteAssetAction,
  suggestAltTextAction,
  updateAssetAction,
} from "@/features/assets/asset-actions";
import { AssetCard } from "@/features/assets/asset-card";
import { AssetUpload } from "@/features/assets/asset-upload";
import {
  ASSET_KIND_LABELS,
  ASSET_KINDS,
  formatBytes,
} from "@/domain/assets/assets";
import { requireProjectOwner } from "@/server/auth/authorization";
import { listAssets } from "@/server/assets/asset-service";
import { getPrisma } from "@/server/db/prisma";

export default async function ProjectAssetsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { userId } = await requireProjectOwner(projectId);
  const assets = await listAssets(getPrisma(), userId, projectId);
  const total = assets.reduce((sum, asset) => sum + asset.byteSize, 0);
  const missingAlt = assets.filter(
    (asset) => asset.mimeType.startsWith("image/") && !asset.altText,
  ).length;
  return (
    <div className="space-y-6">
      <section
        aria-labelledby="assets-upload"
        className="border-default bg-surface rounded-panel border p-6"
      >
        <h2 className="font-display text-xl font-semibold" id="assets-upload">
          Brand assets and files
        </h2>
        <p className="text-secondary mt-2 text-sm">
          Logos, fonts, images and documents for this project, stored on this
          computer. {assets.length === 1 ? "1 file" : `${assets.length} files`}{" "}
          · {formatBytes(total)}
          {missingAlt
            ? ` · ${missingAlt} ${missingAlt === 1 ? "image" : "images"} without ALT text`
            : ""}
          .
        </p>
        <div className="mt-4">
          <AssetUpload projectId={projectId} />
        </div>
      </section>
      {ASSET_KINDS.map((kind) => {
        const group = assets.filter((asset) => asset.kind === kind);
        if (!group.length) return null;
        return (
          <section aria-labelledby={`assets-${kind}`} key={kind}>
            <h2
              className="font-display mb-3 text-lg font-semibold"
              id={`assets-${kind}`}
            >
              {ASSET_KIND_LABELS[kind]}
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {group.map((asset) => {
                const ref = { assetId: asset.id, projectId };
                return (
                  <AssetCard
                    asset={{
                      ...asset,
                      tags: Array.isArray(asset.tags)
                        ? (asset.tags as string[])
                        : [],
                    }}
                    key={asset.id}
                    remove={deleteAssetAction.bind(null, ref)}
                    suggestAlt={suggestAltTextAction.bind(null, ref)}
                    update={updateAssetAction.bind(null, ref)}
                  />
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
