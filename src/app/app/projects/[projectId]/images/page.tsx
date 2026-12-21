import Link from "next/link";

import { IMAGE_MODEL } from "@/domain/image-generation/flux-workflow";
import { generateImageAction } from "@/features/image-studio/generate-actions";
import { GenerateImageForm } from "@/features/image-studio/generate-form";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { listGeneratedImages } from "@/server/image-generation/image-generation-service";

// Fase 12: local image generation with its history (model, parameters,
// image). "Use again" refills the form with the same parameters.
export default async function ImagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { project, userId } = await requireProjectOwner(projectId);
  const history = await listGeneratedImages(getPrisma(), { userId, projectId });
  const one = (name: string) =>
    typeof query[name] === "string" ? (query[name] as string) : "";
  return (
    <div className="max-w-5xl">
      <header>
        <p className="text-secondary text-sm">{project.name}</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">Images</h1>
        <p className="text-secondary mt-3 max-w-prose">
          Generated on this computer with {IMAGE_MODEL.label} (
          {IMAGE_MODEL.licence}) in ComfyUI. Nothing is sent online.
        </p>
      </header>
      <GenerateImageForm
        action={generateImageAction.bind(null, projectId)}
        defaults={{
          prompt: one("prompt"),
          size: one("size") || "square",
          steps: Number(one("steps")) || 4,
          seed: one("seed"),
        }}
      />
      <section className="mt-8">
        <h2 className="font-display text-xl font-semibold">History</h2>
        {history.length === 0 ? (
          <p className="text-secondary mt-3 text-sm">No images yet.</p>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {history.map((entry) => (
              <li
                className="border-default bg-surface rounded-card border p-3"
                key={entry.id}
              >
                {entry.asset ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    alt={entry.record.prompt}
                    className="aspect-square w-full rounded object-cover"
                    src={`/app/media/assets/${entry.asset.id}`}
                  />
                ) : (
                  <p className="text-secondary text-sm">
                    The image was removed from Assets.
                  </p>
                )}
                <p className="mt-2 line-clamp-3 text-sm">
                  {entry.record.prompt}
                </p>
                <p className="text-secondary mt-1 text-xs">
                  {entry.record.modelLabel} · {entry.record.width}×
                  {entry.record.height} · {entry.record.steps} steps · seed{" "}
                  {entry.record.seed} ·{" "}
                  {Math.round(entry.record.durationMs / 1000)} s
                  {entry.edited ? " · edited since" : ""}
                </p>
                <div className="mt-2 flex gap-3 text-xs font-semibold">
                  <Link
                    className="text-link underline"
                    href={`/app/projects/${projectId}/images?${new URLSearchParams({ prompt: entry.record.prompt, size: entry.record.size, steps: String(entry.record.steps), seed: String(entry.record.seed) })}`}
                  >
                    Use again
                  </Link>
                  {entry.asset ? (
                    <Link
                      className="text-link underline"
                      href={`/app/projects/${projectId}/assets/${entry.asset.id}`}
                    >
                      Edit
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
