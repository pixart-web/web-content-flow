import Link from "next/link";
import { notFound } from "next/navigation";

import {
  adjustAction,
  backgroundAction,
  maskEditAction,
  tryOnAction,
  undoEditAction,
} from "@/features/image-studio/image-actions";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";

const field =
  "border-strong bg-surface rounded-control mt-1 w-full border px-2 py-1.5 text-sm";
const button =
  "bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-10 px-4 text-sm font-semibold";
const secondary =
  "border-strong bg-surface hover:bg-surface-subtle rounded-control min-h-10 border px-4 text-sm font-semibold";

function Number_({
  label,
  name,
  value,
  min = 0,
  max = 100,
}: {
  label: string;
  name: string;
  value: number;
  min?: number;
  max?: number;
}) {
  return (
    <label className="text-xs font-semibold">
      {label}
      <input
        className={field}
        defaultValue={value}
        max={max}
        min={min}
        name={name}
        type="number"
      />
    </label>
  );
}

// Fases 13 a 16: edit an image as new revisions; undo restores the
// revision before.
export default async function AssetEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId, assetId } = await params;
  const query = await searchParams;
  const { project, userId } = await requireProjectOwner(projectId);
  const asset = await getPrisma().asset.findFirst({
    where: { id: assetId, projectId, project: { userId } },
    include: { revisions: { orderBy: { revision: "desc" } } },
  });
  if (!asset) notFound();
  const garments = await getPrisma().asset.findMany({
    where: { projectId, role: "garment" },
    select: { id: true, name: true },
  });
  const editable = ["image/png", "image/jpeg", "image/webp"].includes(
    asset.mimeType,
  );
  const latest = asset.revisions[0]!;
  const base = (
    <input name="baseRevision" type="hidden" value={latest.revision} />
  );
  const message = typeof query.message === "string" ? query.message : null;
  return (
    <div className="max-w-5xl space-y-6">
      <nav aria-label="Breadcrumb" className="text-secondary text-sm">
        <Link
          className="text-link underline underline-offset-2"
          href={`/app/projects/${projectId}/assets`}
        >
          Assets
        </Link>{" "}
        / {asset.name}
      </nav>
      <header>
        <p className="text-secondary text-sm">{project.name}</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">
          {asset.name}
        </h1>
        <p className="text-secondary mt-1 text-sm">
          Revision {latest.revision} · {asset.mimeType}
          {asset.role ? ` · ${asset.role}` : ""}
        </p>
      </header>
      {message ? (
        <p
          className="border-default bg-surface-subtle rounded-control border p-3 text-sm"
          role="status"
        >
          {message}
        </p>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt={asset.altText ?? asset.name}
            className="border-default w-full rounded border bg-[repeating-conic-gradient(#ddd_0_25%,#fff_0_50%)] bg-[length:16px_16px]"
            src={`/app/media/assets/${asset.id}?r=${latest.revision}`}
          />
          <form
            action={undoEditAction.bind(null, projectId, asset.id)}
            className="mt-3"
          >
            {base}
            <button className={secondary} disabled={asset.revisions.length < 2}>
              Undo last change
            </button>
          </form>
          <h2 className="mt-6 text-sm font-semibold">History</h2>
          <ol className="text-secondary mt-2 space-y-1 text-xs">
            {asset.revisions.map((revision) => (
              <li key={revision.id}>
                Revision {revision.revision} · {revision.source.toLowerCase()} ·{" "}
                {revision.sha256.slice(0, 12)}… ·{" "}
                {revision.createdAt
                  .toISOString()
                  .slice(0, 16)
                  .replace("T", " ")}
              </li>
            ))}
          </ol>
        </div>
        {editable ? (
          <div className="space-y-6">
            <form
              action={maskEditAction.bind(null, projectId, asset.id)}
              className="border-default bg-surface rounded-card space-y-3 border p-4"
            >
              <h2 className="font-semibold">Edit an area</h2>
              {base}
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-semibold">
                  Mask
                  <select className={field} name="shape">
                    <option value="ellipse">Ellipse</option>
                    <option value="rect">Rectangle</option>
                  </select>
                </label>
                <label className="text-xs font-semibold">
                  Edit
                  <select className={field} name="operation">
                    <option value="blur">Blur</option>
                    <option value="fill">Fill with colour</option>
                    <option value="desaturate">Black and white</option>
                    <option value="brighten">Brighten</option>
                  </select>
                </label>
                <Number_ label="Centre X %" name="x" value={50} />
                <Number_ label="Centre Y %" name="y" value={50} />
                <Number_ label="Width %" name="w" value={30} />
                <Number_ label="Height %" name="h" value={30} />
                <Number_
                  label="Strength"
                  name="amount"
                  value={8}
                  max={100}
                  min={-100}
                />
                <label className="text-xs font-semibold">
                  Colour
                  <input
                    className={`${field} h-9`}
                    defaultValue="#000000"
                    name="colour"
                    type="color"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input name="invert" type="checkbox" /> Edit everything outside
                the mask
              </label>
              <button className={button}>Apply</button>
            </form>
            <form
              action={adjustAction.bind(null, projectId, asset.id)}
              className="border-default bg-surface rounded-card space-y-3 border p-4"
            >
              <h2 className="font-semibold">Adjust</h2>
              <div className="grid grid-cols-2 gap-2">
                <Number_
                  label="Brightness"
                  name="brightness"
                  value={0}
                  min={-100}
                />
                <Number_
                  label="Contrast"
                  name="contrast"
                  value={0}
                  min={-100}
                />
                <Number_
                  label="Saturation"
                  name="saturation"
                  value={0}
                  min={-100}
                />
                <Number_ label="Warmth" name="warmth" value={0} min={-100} />
              </div>
              <p className="text-secondary text-xs">
                To adjust several images at once, select them on the Assets
                page.
              </p>
              <button className={button}>Apply</button>
            </form>
            <form
              action={backgroundAction.bind(null, projectId, asset.id)}
              className="border-default bg-surface rounded-card space-y-3 border p-4"
            >
              <h2 className="font-semibold">New background</h2>
              {base}
              <p className="text-secondary text-xs">
                For product photos on a plain background or with transparency.
                The product area is kept pixel for pixel.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-semibold">
                  Colour
                  <input
                    className={`${field} h-9`}
                    defaultValue="#FFFFFF"
                    name="colour"
                    type="color"
                  />
                </label>
                <Number_
                  label="Tolerance"
                  name="tolerance"
                  value={40}
                  max={200}
                />
              </div>
              <button className={button}>Replace background</button>
            </form>
            <form
              action={tryOnAction.bind(null, projectId, asset.id)}
              className="border-default bg-surface rounded-card space-y-3 border p-4"
            >
              <h2 className="font-semibold">Try on garments</h2>
              {asset.role !== "model-release" ? (
                <p className="text-secondary text-xs">
                  Only photos marked “Person photo (release on file)” can be
                  used. Set the role on the Assets page.
                </p>
              ) : garments.length === 0 ? (
                <p className="text-secondary text-xs">
                  Add garment cut-outs (PNG with transparency) and mark them
                  “Garment cut-out”.
                </p>
              ) : (
                <>
                  <fieldset className="space-y-1 text-xs">
                    <legend className="font-semibold">Garments</legend>
                    {garments.map((garment) => (
                      <label
                        className="flex items-center gap-2"
                        key={garment.id}
                      >
                        <input
                          name="garments"
                          type="checkbox"
                          value={garment.id}
                        />{" "}
                        {garment.name}
                      </label>
                    ))}
                  </fieldset>
                  <div className="grid grid-cols-2 gap-2">
                    <Number_ label="Left %" name="x" value={25} />
                    <Number_ label="Top %" name="y" value={30} />
                    <Number_ label="Width %" name="w" value={50} />
                    <Number_ label="Height %" name="h" value={40} />
                  </div>
                  <button className={button}>Try on</button>
                </>
              )}
            </form>
          </div>
        ) : (
          <p className="text-secondary text-sm">
            Editing works on PNG, JPEG and WebP images.
          </p>
        )}
      </div>
    </div>
  );
}
