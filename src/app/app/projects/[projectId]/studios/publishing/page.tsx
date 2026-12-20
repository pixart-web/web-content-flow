import Link from "next/link";

import {
  revertPublicationAction,
  verifyPublicationAction,
} from "@/features/studios/publishing-actions";
import {
  Check,
  Notice,
  Panel,
  primaryButton,
  searchText,
  secondaryButton,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { listRuns } from "@/server/studios/studio-runs";

type VerifyRun = {
  itemId: string;
  link: string;
  matches: boolean;
  checks: { field: string; expected: string; actual: string; ok: boolean }[];
};

export default async function PublishingPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { userId, project } = await requireProjectOwner(projectId);
  const prisma = getPrisma();
  const [publications, checks] = await Promise.all([
    prisma.wordPressPublication.findMany({
      where: { projectId, project: { userId } },
      orderBy: { updatedAt: "desc" },
      take: 30,
    }),
    listRuns<VerifyRun>(prisma, {
      userId,
      projectId,
      tool: "wp-verify",
      take: 60,
    }),
  ]);
  const items = await prisma.contentItem.findMany({
    where: { id: { in: publications.map((p) => p.contentItemId) } },
    select: {
      id: true,
      title: true,
      module: true,
      _count: { select: { versions: true } },
    },
  });
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="33"
        projectId={projectId}
        projectName={project.name}
        title="Publishing checks"
      >
        For content already sent to WordPress: read the post back and compare
        its title, status and excerpt with what was sent, or put the previous
        version back on the same post. Use a test site.
      </StudioHeader>
      <Notice message={searchText(query.message)} />
      {publications.length === 0 ? (
        <Panel title="Nothing published yet">
          <p className="text-secondary text-sm">
            Connect a test WordPress site in{" "}
            <Link className="underline" href="/app/settings/wordpress">
              Settings
            </Link>{" "}
            and send content to it from the content page.
          </p>
        </Panel>
      ) : (
        <ul>
          {publications.map((publication) => {
            const item = items.find((i) => i.id === publication.contentItemId);
            const last = checks.find(
              (c) => c.metadata.itemId === publication.contentItemId,
            );
            return (
              <li key={publication.id}>
                <Panel title={item?.title ?? "Content"}>
                  <p className="text-secondary text-sm">
                    {publication.siteUrl} · {publication.postType} #
                    {publication.remotePostId} · {publication.remoteStatus} ·
                    updated {publication.updatedAt.toLocaleString("en-GB")}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <form
                      action={verifyPublicationAction.bind(
                        null,
                        projectId,
                        publication.contentItemId,
                      )}
                    >
                      <button className={primaryButton}>
                        Check what WordPress shows
                      </button>
                    </form>
                    <form
                      action={revertPublicationAction.bind(
                        null,
                        projectId,
                        publication.contentItemId,
                      )}
                    >
                      <button
                        className={secondaryButton}
                        disabled={(item?._count.versions ?? 0) < 2}
                      >
                        Put the previous version back
                      </button>
                    </form>
                  </div>
                  {last ? (
                    <ul className="mt-3 space-y-1">
                      {last.metadata.checks.map((check) => (
                        <Check key={check.field} ok={check.ok}>
                          {check.field}:{" "}
                          {check.ok
                            ? `“${check.actual}”`
                            : `sent “${check.expected}”, WordPress shows “${check.actual}”`}
                        </Check>
                      ))}
                      <li className="text-secondary text-xs">
                        Checked {last.createdAt.toLocaleString("en-GB")}
                      </li>
                    </ul>
                  ) : null}
                </Panel>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
