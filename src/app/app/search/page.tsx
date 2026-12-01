import Link from "next/link";

import { normalizeQuery } from "@/domain/search/search-text";
import { WORKFLOW_LABELS } from "@/domain/workflow/content-workflow";
import { STUDIO_MODULES } from "@/features/studio/studio-modules";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { searchWorkspace } from "@/server/services/search-service";

const MODULE_LABEL = Object.fromEntries(
  STUDIO_MODULES.map((entry) => [entry.module, entry.label]),
);

// Pesquisa global across every project of this workspace.
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const user = await requireUser("/app/search");
  const query = normalizeQuery(raw.q);
  const results = await searchWorkspace(getPrisma(), user.id, query);
  const total =
    results.projects.length + results.content.length + results.knowledge.length;
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="font-display text-4xl font-semibold tracking-tight">
        Search
      </h1>
      <form action="/app/search" className="mt-6 flex gap-2" role="search">
        <label className="sr-only" htmlFor="global-search">
          Search projects, content and knowledge
        </label>
        <input
          autoFocus
          className="border-strong bg-surface rounded-control min-h-11 flex-1 border px-3"
          defaultValue={query}
          id="global-search"
          minLength={2}
          name="q"
          placeholder="Search projects, content and knowledge"
          type="search"
        />
        <button className="bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-11 px-4 text-sm font-semibold">
          Search
        </button>
      </form>
      {query.length >= 2 ? (
        <p aria-live="polite" className="text-secondary mt-4 text-sm">
          {total === 0
            ? `Nothing found for “${query}”.`
            : `${total} result${total === 1 ? "" : "s"} for “${query}”.`}
        </p>
      ) : (
        <p className="text-secondary mt-4 text-sm">
          Type at least 2 characters. Search reads the latest version of every
          piece of content and every knowledge document, on this computer.
        </p>
      )}

      {results.projects.length > 0 ? (
        <section className="mt-8">
          <h2 className="font-display text-xl font-semibold">Projects</h2>
          <ul className="mt-3 space-y-2">
            {results.projects.map((project) => (
              <li key={project.id}>
                <Link
                  className="font-semibold hover:underline"
                  href={`/app/projects/${project.id}`}
                >
                  {project.name}
                </Link>
                <span className="text-secondary text-sm">
                  {" "}
                  · {project.brandName}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {results.content.length > 0 ? (
        <section className="mt-8">
          <h2 className="font-display text-xl font-semibold">Content</h2>
          <ul className="mt-3 space-y-3">
            {results.content.map((item) => (
              <li
                className="border-default bg-surface rounded-card border p-4"
                key={item.id}
              >
                <p className="text-secondary text-xs">
                  {MODULE_LABEL[item.module] ?? item.module} ·{" "}
                  {WORKFLOW_LABELS[
                    item.status as keyof typeof WORKFLOW_LABELS
                  ] ?? item.status}{" "}
                  · {item.projectName}
                </p>
                <Link
                  className="mt-1 block font-semibold hover:underline"
                  href={`/app/projects/${item.projectId}/content/${item.module.toLocaleLowerCase()}/${item.id}`}
                >
                  {item.title}
                </Link>
                <p className="text-secondary mt-1 text-sm">{item.snippet}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {results.knowledge.length > 0 ? (
        <section className="mt-8">
          <h2 className="font-display text-xl font-semibold">Knowledge</h2>
          <ul className="mt-3 space-y-3">
            {results.knowledge.map((document) => (
              <li
                className="border-default bg-surface rounded-card border p-4"
                key={document.id}
              >
                <p className="text-secondary text-xs">{document.projectName}</p>
                <Link
                  className="mt-1 block font-semibold hover:underline"
                  href={`/app/projects/${document.projectId}/knowledge`}
                >
                  {document.title}
                </Link>
                <p className="text-secondary mt-1 text-sm">
                  {document.snippet}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
