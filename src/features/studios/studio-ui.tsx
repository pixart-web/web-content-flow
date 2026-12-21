import Link from "next/link";
import type { ReactNode } from "react";

export const field =
  "border-strong bg-surface rounded-control mt-1 w-full border px-3 py-2 text-sm font-normal";
export const primaryButton =
  "bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-11 px-4 text-sm font-semibold";
export const secondaryButton =
  "border-strong bg-surface hover:bg-surface-subtle rounded-control min-h-11 border px-4 text-sm font-semibold";

export function StudioHeader({
  projectId,
  projectName,
  title,
  phases,
  children,
}: {
  projectId: string;
  projectName: string;
  title: string;
  phases: string;
  children: ReactNode;
}) {
  return (
    <header>
      <p className="text-secondary text-sm">
        <Link className="underline" href={`/app/projects/${projectId}/studios`}>
          Studios
        </Link>{" "}
        · {projectName}
      </p>
      <h1 className="font-display mt-1 text-3xl font-semibold">{title}</h1>
      <p className="text-secondary mt-1 text-xs tracking-wide uppercase">
        Phases {phases}
      </p>
      <div className="text-secondary mt-3 max-w-prose">{children}</div>
    </header>
  );
}

export function Notice({
  message,
  tone = "status",
}: {
  message: string | undefined;
  tone?: "status" | "alert";
}) {
  if (!message) return null;
  return (
    <p
      className="border-default bg-surface-subtle rounded-control mt-4 border p-3 text-sm"
      role={tone}
    >
      {message}
    </p>
  );
}

export function Panel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="border-default bg-surface rounded-card mt-6 border p-4">
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Check({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className="flex gap-2 text-sm">
      <span aria-hidden className={ok ? "text-success" : "text-danger"}>
        {ok ? "✓" : "✗"}
      </span>
      <span>
        <span className="sr-only">{ok ? "Passed: " : "Failed: "}</span>
        {children}
      </span>
    </li>
  );
}

export function MediaPreview({
  assetId,
  mimeType,
  label,
}: {
  assetId: string;
  mimeType: string;
  label: string;
}) {
  const src = `/app/media/assets/${assetId}`;
  if (mimeType.startsWith("video/"))
    return (
      <video
        aria-label={label}
        className="bg-surface-subtle mt-2 max-h-96 rounded"
        controls
        preload="metadata"
        src={src}
      />
    );
  if (mimeType.startsWith("audio/"))
    return (
      <audio
        aria-label={label}
        className="mt-2 w-full"
        controls
        preload="metadata"
        src={src}
      />
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={label}
      className="mt-2 max-h-72 rounded object-contain"
      src={src}
    />
  );
}

export const searchText = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;
