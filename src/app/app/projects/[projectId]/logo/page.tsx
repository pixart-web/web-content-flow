import Link from "next/link";

import {
  initialsOf,
  logoFonts,
  logoLayouts,
  logoShapes,
  type LogoSpec,
  LogoSpecSchema,
  renderLogoSvg,
} from "@/domain/logo/logo-spec";
import { saveLogoAction } from "@/features/logo/logo-actions";
import { SaveLogoButton } from "@/features/logo/save-logo-button";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { listProjectLogos } from "@/server/logo/logo-service";

const dataUrl = (svg: string) =>
  `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

// Fase 09: a vector logo from the brand name, shape and colours. The SVG
// keeps its spec, so a saved logo reopens here for editing.
export default async function LogoPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { project, userId } = await requireProjectOwner(projectId);
  const one = (name: string) =>
    typeof query[name] === "string" ? (query[name] as string) : undefined;
  const name = one("name") ?? project.brandName;
  const candidate = {
    version: 1,
    name,
    initials: one("initials") || initialsOf(name),
    shape: one("shape") ?? "rounded",
    layout: one("layout") ?? "horizontal",
    font: one("font") ?? "sans",
    primary: one("primary") ?? "#4F46E5",
    secondary: one("secondary") ?? "#FFFFFF",
  };
  const parsed = LogoSpecSchema.safeParse(candidate);
  const spec: LogoSpec | null = parsed.success ? parsed.data : null;
  const logos = await listProjectLogos(getPrisma(), { userId, projectId });
  const field =
    "border-strong bg-surface rounded-control mt-1 w-full border px-3 py-2 text-sm";
  const select = (
    label: string,
    key: "shape" | "layout" | "font",
    options: readonly string[],
  ) => (
    <label className="text-sm font-semibold">
      {label}
      <select className={field} defaultValue={candidate[key]} name={key}>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
  const editHref = (value: LogoSpec) =>
    `/app/projects/${projectId}/logo?${new URLSearchParams({
      name: value.name,
      initials: value.initials,
      shape: value.shape,
      layout: value.layout,
      font: value.font,
      primary: value.primary,
      secondary: value.secondary,
    })}`;
  return (
    <div className="max-w-4xl">
      <header>
        <p className="text-secondary text-sm">{project.name}</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">Logo</h1>
        <p className="text-secondary mt-3 max-w-prose">
          A vector logo with a transparent background. Saved logos are reopened
          and checked at 32, 256 and 1024 pixels.
        </p>
      </header>
      <form className="border-default bg-surface rounded-card mt-6 grid gap-3 border p-4 sm:grid-cols-4">
        <label className="text-sm font-semibold sm:col-span-2">
          Name
          <input
            className={field}
            defaultValue={candidate.name}
            maxLength={40}
            name="name"
          />
        </label>
        <label className="text-sm font-semibold">
          Initials
          <input
            className={field}
            defaultValue={one("initials") ?? ""}
            maxLength={3}
            name="initials"
            placeholder={initialsOf(name)}
          />
        </label>
        {select("Shape", "shape", logoShapes)}
        {select("Layout", "layout", logoLayouts)}
        {select("Font", "font", logoFonts)}
        <label className="text-sm font-semibold">
          Main colour
          <input
            className={`${field} h-10`}
            defaultValue={candidate.primary}
            name="primary"
            type="color"
          />
        </label>
        <label className="text-sm font-semibold">
          Initials colour
          <input
            className={`${field} h-10`}
            defaultValue={candidate.secondary}
            name="secondary"
            type="color"
          />
        </label>
        <button className="border-strong bg-surface hover:bg-surface-subtle rounded-control min-h-11 border px-4 text-sm font-semibold sm:col-span-4 sm:justify-self-start">
          Preview
        </button>
      </form>
      {spec ? (
        <section className="mt-6 space-y-4" aria-label="Preview">
          <div className="rounded-card grid gap-4 border border-dashed p-6 sm:grid-cols-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={`${spec.name} logo on a light background`}
              className="max-h-40 bg-white p-4"
              src={dataUrl(renderLogoSvg(spec))}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={`${spec.name} logo on a dark background`}
              className="max-h-40 bg-neutral-900 p-4"
              src={dataUrl(renderLogoSvg(spec))}
            />
          </div>
          <SaveLogoButton
            action={saveLogoAction.bind(null, projectId)}
            spec={Object.fromEntries(
              Object.entries(spec).map(([key, value]) => [key, String(value)]),
            )}
          />
        </section>
      ) : (
        <p className="text-danger mt-6 text-sm" role="alert">
          Check the logo fields.
        </p>
      )}
      <section className="mt-10">
        <h2 className="font-display text-xl font-semibold">Saved logos</h2>
        {logos.length === 0 ? (
          <p className="text-secondary mt-3 text-sm">No SVG logos yet.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {logos.map(({ asset, spec: saved, check, missing }) => (
              <li
                className="border-default bg-surface rounded-card border p-4"
                key={asset.id}
              >
                <p className="font-semibold">{asset.fileName}</p>
                <p className="text-secondary text-sm">
                  {missing
                    ? "The file is missing from disk."
                    : check?.ok
                      ? "Transparent background · scales from 32 to 1024 px"
                      : (check?.issues.join(" ") ?? "Could not be checked.")}
                </p>
                {saved ? (
                  <Link
                    className="text-link mt-2 inline-block text-sm font-semibold underline"
                    href={editHref(saved)}
                  >
                    Reopen and edit
                  </Link>
                ) : (
                  <p className="text-secondary mt-2 text-xs">
                    Not made here, so it cannot be edited as a logo.
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
