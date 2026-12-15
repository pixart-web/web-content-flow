import Link from "next/link";

import { buildSitemap } from "@/domain/website/sitemap";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { websitePages } from "@/server/services/sitemap-service";

export default async function SitemapPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { userId, project } = await requireProjectOwner(projectId);
  const pages = await websitePages(getPrisma(), userId, projectId);
  const map = buildSitemap(pages);
  const base = project.websiteUrl ?? null;
  return (
    <div className="space-y-6">
      <section className="border-default bg-surface rounded-panel border p-6">
        <h2 className="font-display text-xl font-semibold">
          Sitemap and navigation
        </h2>
        <p className="text-secondary mt-2 text-sm">
          Built from the website pages of this project. Page addresses come from
          each page key.{" "}
          {base ? (
            <>Site address: {base}.</>
          ) : (
            <>
              Add the site address on the{" "}
              <Link
                className="text-link underline"
                href={`/app/projects/${projectId}`}
              >
                project overview
              </Link>{" "}
              for full links in sitemap.xml.
            </>
          )}
        </p>
        <ul className="mt-3 grid gap-1 text-sm">
          {!map.hasHome ? (
            <li className="text-error">There is no home page.</li>
          ) : null}
          {!map.hasContact ? (
            <li className="text-error">There is no contact page.</li>
          ) : null}
          {map.duplicates.map((d) => (
            <li className="text-error" key={d.path}>
              {d.names.join(" and ")} share the address {d.path}.
            </li>
          ))}
        </ul>
        <a
          className="text-link mt-3 inline-block text-sm font-semibold underline underline-offset-2"
          href={`/app/projects/${projectId}/sitemap/xml`}
        >
          Download sitemap.xml (approved and published pages)
        </a>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="menu-heading"
          className="border-default bg-surface rounded-panel border p-6"
        >
          <h2 className="font-display text-lg font-semibold" id="menu-heading">
            Menus
          </h2>
          <h3 className="mt-4 text-sm font-semibold">Main menu</h3>
          <nav aria-label="Main menu preview" className="mt-2">
            <ul className="flex flex-wrap gap-2">
              {map.mainMenu.map((entry) => (
                <li
                  className="border-default rounded-pill border px-3 py-1 text-sm"
                  key={entry.path}
                >
                  {entry.label}
                </li>
              ))}
            </ul>
          </nav>
          {map.footerMenu.length ? (
            <>
              <h3 className="mt-4 text-sm font-semibold">Footer</h3>
              <ul className="text-secondary mt-2 flex flex-wrap gap-3 text-sm">
                {map.footerMenu.map((entry) => (
                  <li key={entry.path}>{entry.label}</li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
        <section
          aria-labelledby="tree-heading"
          className="border-default bg-surface rounded-panel border p-6"
        >
          <h2 className="font-display text-lg font-semibold" id="tree-heading">
            Pages
          </h2>
          {map.tree.length ? (
            <ul className="mt-3 grid gap-2">
              {map.tree.map((page) => (
                <li
                  className={`flex flex-wrap items-center justify-between gap-2 text-sm ${page.path === "/" ? "" : "pl-5"}`}
                  key={page.id}
                >
                  <Link
                    className="text-link underline underline-offset-2"
                    href={`/app/projects/${projectId}/content/website/${page.id}`}
                  >
                    {page.pageName}
                  </Link>
                  <span className="text-secondary font-mono text-xs">
                    {page.path} · {page.status.toLocaleLowerCase()}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-secondary mt-3 text-sm">No website pages yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}
