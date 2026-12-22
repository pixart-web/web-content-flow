import {
  restoreSiteAction,
  startSiteAction,
} from "@/features/studios/website-editor-actions";
import { WebsiteEditor } from "@/features/studios/website-editor";
import {
  field,
  Notice,
  Panel,
  primaryButton,
  searchText,
  secondaryButton,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { openSite, siteImages } from "@/server/studios/website-editor-studio";

export default async function WebsiteEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { userId, project } = await requireProjectOwner(projectId);
  const owner = { userId, projectId };
  const [site, images] = await Promise.all([
    openSite(getPrisma(), owner),
    siteImages(getPrisma(), owner),
  ]);
  const preview = `/app/projects/${projectId}/studios/website-editor/preview`;

  return (
    <div className="max-w-7xl">
      <StudioHeader
        phases="30 · 31"
        projectId={projectId}
        projectName={project.name}
        title="Website editor"
      >
        Edit the site page by page and see it at phone, tablet and desktop
        widths. Every save is a revision you can go back to. Sections can move
        with the keyboard, entrances are switched off for visitors who ask for
        less motion, and every link can be reached with Tab.
      </StudioHeader>
      <Notice message={searchText(query.message)} />

      {site ? (
        <>
          <WebsiteEditor
            images={images}
            presentation={site.presentation}
            projectId={projectId}
            siteName={site.siteName}
            theme={site.theme.body}
            website={site.website}
          />
          <Panel title="Revisions">
            <p className="text-secondary text-sm">
              Revision {site.website.revision} is current.{" "}
              <a
                className="underline"
                href={preview}
                rel="noreferrer"
                target="_blank"
              >
                Open the saved site
              </a>
              .
            </p>
            <form
              action={restoreSiteAction.bind(null, projectId)}
              className="mt-3 flex flex-wrap items-end gap-2"
            >
              <label className="text-sm font-semibold">
                Restore revision
                <select className={field} name="revision">
                  {site.revisions
                    .filter((r) => r.revision !== site.website.revision)
                    .map((r) => (
                      <option key={r.revision} value={r.revision}>
                        {r.revision} · {r.createdAt.toLocaleString("en-GB")}
                      </option>
                    ))}
                </select>
              </label>
              <button
                className={secondaryButton}
                disabled={site.revisions.length < 2}
                type="submit"
              >
                Restore
              </button>
            </form>
            <p className="text-secondary mt-2 text-xs">
              Restoring adds a copy of that revision as the newest one; no
              revision is deleted. Unsaved edits are lost.
            </p>
          </Panel>
        </>
      ) : (
        <Panel title="Start the site">
          <p className="text-secondary text-sm">
            The site starts from the page map in Site plan and the colours and
            fonts of the brand kit.
          </p>
          <form action={startSiteAction.bind(null, projectId)} className="mt-3">
            <button className={primaryButton} type="submit">
              Start the site
            </button>
          </form>
        </Panel>
      )}
    </div>
  );
}
