import Link from "next/link";

import type { SeoCheck } from "@/domain/seo/seo-audit";
import { CopyButton } from "@/components/ui/copy-button";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { getProjectSeo } from "@/server/services/seo-service";

const STATUS_STYLE: Record<SeoCheck["status"], string> = {
  pass: "text-success",
  warn: "text-warning",
  fail: "text-error",
};
const STATUS_TEXT: Record<SeoCheck["status"], string> = {
  pass: "Pass",
  warn: "Improve",
  fail: "Fix",
};

function scoreTone(score: number) {
  return score >= 80 ? "Good" : score >= 60 ? "Needs work" : "Weak";
}

function Checks({ checks }: { checks: SeoCheck[] }) {
  return (
    <ul className="mt-3 space-y-2">
      {checks.map((item) => (
        <li className="flex gap-3 text-sm" key={item.id}>
          <span
            className={`w-16 shrink-0 font-semibold ${STATUS_STYLE[item.status]}`}
          >
            {STATUS_TEXT[item.status]}
          </span>
          <span>
            <span className="font-semibold">{item.label}.</span>{" "}
            <span className="text-secondary">{item.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// SEO Studio: on-page analysis of the project's website pages and articles,
// computed on this computer from the saved content (no AI, no network).
export default async function ProjectSeoPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { project } = await requireProjectOwner(projectId);
  const { report, jsonLd, itemPaths, images } = await getProjectSeo(
    getPrisma(),
    project,
  );
  const names = Object.fromEntries(
    report.pages.map((page) => [page.document.id, page.document.name]),
  );
  return (
    <div className="max-w-5xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-secondary text-sm">{project.name}</p>
          <h1 className="font-display mt-1 text-3xl font-semibold">
            SEO Studio
          </h1>
          <p className="text-secondary mt-3 max-w-prose">
            On-page analysis of the website pages and articles in this project:
            metadata, headings, focus keyword, readability, internal links and
            structured data. It runs on this computer and needs no AI.
          </p>
        </div>
        {report.pages.length > 0 ? (
          <a
            className="border-strong bg-surface hover:bg-surface-subtle rounded-control inline-flex min-h-11 items-center border px-4 text-sm font-semibold"
            href={`/app/projects/${projectId}/seo/report`}
          >
            Download report (.md)
          </a>
        ) : null}
      </header>

      {report.pages.length === 0 ? (
        <p className="border-default bg-surface-subtle rounded-card mt-8 border p-5 text-sm">
          Nothing to analyse yet. Generate website pages or an article draft,
          then come back here.{" "}
          <Link
            className="text-link font-semibold underline"
            href={`/app/projects/${projectId}/content/website`}
          >
            Open Website
          </Link>
        </p>
      ) : (
        <>
          <section
            aria-label="Summary"
            className="mt-8 grid gap-4 sm:grid-cols-3"
          >
            <div className="border-default bg-surface rounded-card border p-5">
              <p className="text-secondary text-sm">Overall score</p>
              <p className="font-display mt-2 text-5xl font-semibold">
                {report.score}
                <span className="text-secondary text-xl">/100</span>
              </p>
              <p className="text-secondary mt-1 text-sm">
                {scoreTone(report.score)}
              </p>
            </div>
            <div className="border-default bg-surface rounded-card border p-5">
              <p className="text-secondary text-sm">Pages analysed</p>
              <p className="font-display mt-2 text-5xl font-semibold">
                {report.pages.length}
              </p>
              <p className="text-secondary mt-1 text-sm">
                {
                  report.pages.filter((page) =>
                    page.checks.some((item) => item.status === "fail"),
                  ).length
                }{" "}
                with something to fix
              </p>
            </div>
            <div className="border-default bg-surface rounded-card border p-5">
              <p className="text-secondary text-sm">Internal links</p>
              <p className="font-display mt-2 text-5xl font-semibold">
                {report.links.length}
              </p>
              <p className="text-secondary mt-1 text-sm">suggested</p>
            </div>
          </section>

          <section className="mt-8">
            <h2 className="font-display text-xl font-semibold">Site</h2>
            <Checks checks={report.siteChecks} />
          </section>

          {images.some((image) => image.status !== "pass") ? (
            <section className="mt-8">
              <h2 className="font-display text-xl font-semibold">
                Image ALT text
              </h2>
              <ul className="mt-3 space-y-2 text-sm">
                {images
                  .filter((image) => image.status !== "pass")
                  .map((image) => (
                    <li key={image.id}>
                      <strong>{image.name}</strong>
                      {image.altText ? ` — “${image.altText}”` : ""}:{" "}
                      {image.issues.join(" ")}
                    </li>
                  ))}
              </ul>
              <a
                className="text-link mt-3 inline-flex min-h-11 items-center text-sm font-semibold"
                href={`/app/projects/${projectId}/assets`}
              >
                Edit ALT text in Assets
              </a>
            </section>
          ) : null}

          {report.links.length > 0 ? (
            <section className="mt-8">
              <h2 className="font-display text-xl font-semibold">
                Internal link suggestions
              </h2>
              <ul className="mt-3 space-y-2 text-sm">
                {report.links.map((link) => (
                  <li key={`${link.fromId}-${link.toId}`}>
                    In <strong>{names[link.fromId]}</strong>, link “
                    {link.anchor}” to <strong>{names[link.toId]}</strong>.
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="mt-8 space-y-4">
            <h2 className="font-display text-xl font-semibold">Pages</h2>
            {report.pages.map((page) => {
              const blocks = jsonLd[page.document.id] ?? [];
              const script = blocks
                .map(
                  (block) =>
                    `<script type="application/ld+json">\n${JSON.stringify(block, null, 2)}\n</script>`,
                )
                .join("\n");
              return (
                <article
                  className="border-default bg-surface rounded-card border p-5"
                  key={page.document.id}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">
                        {itemPaths[page.document.id] ? (
                          <Link
                            className="hover:underline"
                            href={itemPaths[page.document.id]!}
                          >
                            {page.document.name}
                          </Link>
                        ) : (
                          page.document.name
                        )}
                      </h3>
                      <p className="text-secondary text-sm">
                        {page.document.path} · {page.stats.words} words ·
                        readability {page.stats.readability} (
                        {page.stats.readabilityLabel.toLocaleLowerCase()})
                        {page.document.primaryKeyword
                          ? ` · focus “${page.document.primaryKeyword}”`
                          : ""}
                      </p>
                    </div>
                    <p
                      aria-label={`Score ${page.score} out of 100`}
                      className="font-display text-3xl font-semibold"
                    >
                      {page.score}
                    </p>
                  </div>
                  {page.document.title ? (
                    <div className="border-default rounded-control mt-4 border p-3">
                      <p className="text-secondary text-xs">
                        Search result preview
                      </p>
                      <p className="text-link mt-1 truncate text-base">
                        {page.document.title}
                      </p>
                      <p className="text-secondary line-clamp-2 text-sm">
                        {page.document.metaDescription}
                      </p>
                    </div>
                  ) : null}
                  <Checks checks={page.checks} />
                  <details className="mt-4">
                    <summary className="cursor-pointer text-sm font-semibold">
                      Structured data (JSON-LD)
                    </summary>
                    <div className="mt-2 flex justify-end">
                      <CopyButton label="Copy JSON-LD" text={script} />
                    </div>
                    <pre className="bg-surface-subtle rounded-control mt-2 max-h-80 overflow-auto p-3 text-xs">
                      {script}
                    </pre>
                  </details>
                </article>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
