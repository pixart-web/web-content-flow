import Link from "next/link";
import { notFound } from "next/navigation";

import {
  FORMATS,
  layoutComposition,
  layoutIssues,
  renderCompositionSvg,
} from "@/domain/graphic/composition";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { loadBrandKit } from "@/server/graphic/brand-kit-service";

const dataUrl = (svg: string) =>
  `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

// Fases 10 e 11: the brand kit applied to two formats. The same content is
// re-laid for each format, so the vertical version never crops the square.
export default async function BrandKitPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { project, userId } = await requireProjectOwner(projectId);
  const versionId = typeof query.version === "string" ? query.version : null;
  const loaded = await loadBrandKit(getPrisma(), {
    userId,
    projectId,
    versionId,
  });
  if (!loaded) notFound();
  const { kit, version, currentVersionId, versions, sample } = loaded;
  const title =
    typeof query.title === "string" && query.title.trim()
      ? query.title.trim().slice(0, 300)
      : sample.title;
  const content = {
    title,
    ...(sample.body ? { body: sample.body } : {}),
    ...(sample.cta ? { cta: sample.cta } : {}),
  };
  const previews = [FORMATS.square, FORMATS.story].map((format) => {
    const layout = layoutComposition(content, kit, format);
    return {
      format,
      svg: renderCompositionSvg(layout),
      issues: layoutIssues(layout, content),
    };
  });
  const viewingOld = version && version.id !== currentVersionId;
  return (
    <div className="max-w-5xl">
      <header>
        <p className="text-secondary text-sm">{project.name}</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">Brand kit</h1>
        <p className="text-secondary mt-3 max-w-prose">
          Colours and fonts from the Brand Profile and the newest SVG logo,
          applied to two formats.
        </p>
      </header>
      {!version ? (
        <p
          className="border-default bg-surface-subtle rounded-control mt-4 border p-3 text-sm"
          role="status"
        >
          There is no Brand Profile yet, so default colours are shown.
        </p>
      ) : null}
      <section
        className="mt-6 flex flex-wrap items-center gap-3"
        aria-label="Kit"
      >
        {[
          ["Background", kit.background],
          ["Text", kit.text],
          ["Primary", kit.primary],
          ["Accent", kit.accent],
        ].map(([label, hex]) => (
          <span
            className="border-default rounded-pill flex items-center gap-2 border px-3 py-1 text-xs font-semibold"
            key={label}
          >
            <span
              aria-hidden
              className="border-default inline-block size-4 rounded-full border"
              style={{ background: hex }}
            />
            {label} {hex}
          </span>
        ))}
        <span className="text-secondary text-xs">
          Headings: {kit.headingFont.name} · Text: {kit.bodyFont.name} · Logo:{" "}
          {kit.logoSvg ? "newest SVG" : "none yet"}
          {kit.logoSvg ? null : (
            <>
              {" "}
              (
              <Link
                className="text-link underline"
                href={`/app/projects/${projectId}/logo`}
              >
                make one
              </Link>
              )
            </>
          )}
        </span>
      </section>
      <form className="mt-4 flex flex-wrap items-end gap-3">
        {versionId ? (
          <input name="version" type="hidden" value={versionId} />
        ) : null}
        <label className="grow text-sm font-semibold">
          Title
          <input
            className="border-strong bg-surface rounded-control mt-1 w-full border px-3 py-2 text-sm"
            defaultValue={title}
            maxLength={300}
            name="title"
          />
        </label>
        <button className="border-strong bg-surface hover:bg-surface-subtle rounded-control min-h-11 border px-4 text-sm font-semibold">
          Update
        </button>
      </form>
      <div className="mt-6 grid gap-6 sm:grid-cols-[1fr_0.6fr] sm:items-start">
        {previews.map((preview) => (
          <figure key={preview.format.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={`${preview.format.label} with the brand kit`}
              className="border-default w-full rounded border"
              src={dataUrl(preview.svg)}
            />
            <figcaption className="text-secondary mt-2 text-xs">
              {preview.format.label} · {preview.format.width}×
              {preview.format.height}
              {preview.issues.length
                ? ` · ${preview.issues.join(" ")}`
                : " · Nothing cut"}
            </figcaption>
          </figure>
        ))}
      </div>
      <a
        className="text-link mt-4 inline-block text-sm font-semibold underline"
        href={`/app/projects/${projectId}/brand-kit/print-proof?${new URLSearchParams({ title })}`}
      >
        Download an A4 print proof (PDF, 3 mm bleed, 300 dpi)
      </a>
      {versions.length > 1 ? (
        <section className="mt-10">
          <h2 className="font-display text-xl font-semibold">
            Brand Profile versions
          </h2>
          <p className="text-secondary mt-1 text-sm">
            Preview an older version here, then restore it in the Brand Profile.
            {viewingOld ? " You are viewing an older version." : ""}
          </p>
          <ul className="mt-3 flex flex-wrap gap-2 text-sm">
            {versions.map((v) => (
              <li key={v.id}>
                <Link
                  aria-current={
                    v.id === (version?.id ?? null) ? "true" : undefined
                  }
                  className="border-default rounded-pill aria-[current=true]:bg-surface-selected inline-block border px-3 py-1 font-semibold"
                  href={`/app/projects/${projectId}/brand-kit?version=${v.id}`}
                >
                  Version {v.versionNumber}
                  {v.id === currentVersionId ? " (current)" : ""}
                </Link>
              </li>
            ))}
          </ul>
          <Link
            className="text-link mt-3 inline-block text-sm font-semibold underline"
            href={`/app/projects/${projectId}/brand-profile`}
          >
            Restore a version in the Brand Profile
          </Link>
        </section>
      ) : null}
    </div>
  );
}
