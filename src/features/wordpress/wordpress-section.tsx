import Link from "next/link";

import { canPublishLive } from "@/domain/wordpress/wordpress";
import { WorkflowStatusSchema } from "@/domain/workflow/content-workflow";
import { getPrisma } from "@/server/db/prisma";
import { listPublications } from "@/server/wordpress/wordpress-publish-service";
import { getWordPressSettings } from "@/server/wordpress/wordpress-settings";

import {
  publishToWordPressAction,
  syncWordPressAction,
} from "./wordpress-actions";
import { WordPressPublishForm, WordPressSyncForm } from "./wordpress-forms";

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  publish: "Published",
  future: "Scheduled",
  pending: "Pending review",
  private: "Private",
  trash: "In the trash",
  deleted: "Deleted on the site",
};

/** Send one content item to the connected WordPress site. */
export async function WordPressSection({
  userId,
  path,
  item,
}: {
  userId: string;
  path: string;
  item: {
    id: string;
    module: string;
    type: string;
    status: string;
    projectId?: string;
  };
}) {
  if (item.module === "COPY" && item.type === "FOUNDATION_COPY") return null;
  const prisma = getPrisma();
  const [settings, publications, images] = await Promise.all([
    getWordPressSettings(prisma, userId),
    listPublications(prisma, userId, item.id),
    item.projectId
      ? prisma.asset.findMany({
          where: {
            projectId: item.projectId,
            project: { userId },
            mimeType: { startsWith: "image/" },
          },
          select: { id: true, name: true },
          orderBy: { createdAt: "desc" },
          take: 100,
        })
      : Promise.resolve([]),
  ]);
  const status = WorkflowStatusSchema.safeParse(item.status);
  const approved = status.success && canPublishLive(status.data);
  return (
    <section
      aria-labelledby="wordpress-heading"
      className="border-default bg-surface rounded-card border p-4"
    >
      <h3 className="font-semibold" id="wordpress-heading">
        WordPress
      </h3>
      {!settings.configured ? (
        <p className="text-secondary mt-1 text-sm">
          <Link
            className="text-link underline underline-offset-2"
            href="/app/settings/wordpress"
          >
            Connect a WordPress site
          </Link>{" "}
          to send this content as a draft, publish it or schedule it.
        </p>
      ) : (
        <>
          <p className="text-secondary mt-1 text-sm">
            Sends the current version to {settings.siteUrl}. Sending again
            updates the same post.
          </p>
          {publications.length ? (
            <ul className="mt-3 space-y-1 text-sm">
              {publications.map((publication) => (
                <li key={publication.id}>
                  {publication.postType === "page" ? "Page" : "Post"} ·{" "}
                  {STATUS_LABELS[publication.remoteStatus] ??
                    publication.remoteStatus}
                  {publication.scheduledAt
                    ? ` for ${publication.scheduledAt.toISOString().slice(0, 16).replace("T", " ")} UTC`
                    : ""}
                  {publication.link ? (
                    <>
                      {" · "}
                      <a
                        className="text-link underline underline-offset-2"
                        href={publication.link}
                        rel="noreferrer"
                        target="_blank"
                      >
                        Open
                      </a>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {publications.length ? (
            <WordPressSyncForm
              action={syncWordPressAction.bind(null, {
                itemId: item.id,
                path,
              })}
            />
          ) : null}
          <WordPressPublishForm
            action={publishToWordPressAction.bind(null, {
              itemId: item.id,
              path,
            })}
            approved={approved}
            images={images}
          />
        </>
      )}
    </section>
  );
}
