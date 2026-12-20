import Link from "next/link";

import {
  Check,
  field,
  MediaPreview,
  Notice,
  Panel,
  primaryButton,
  searchText,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { verticalAction } from "@/features/studios/vertical-actions";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { voiceProfile } from "@/server/studios/audio-studio-service";
import { listRuns, ownedAssets } from "@/server/studios/studio-runs";
import { VERTICAL_SAFE_AREA } from "@/server/video/vertical-video";

export default async function VerticalVideoPage({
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
  const owner = { userId, projectId };
  const [videos, runs, profile] = await Promise.all([
    ownedAssets(prisma, { ...owner, mimePrefix: "video/" }),
    listRuns<{ checks: { label: string; ok: boolean }[] }>(prisma, {
      ...owner,
      tool: "vertical",
      take: 6,
    }),
    voiceProfile(prisma, owner),
  ]);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="35"
        projectId={projectId}
        projectName={project.name}
        title="Vertical video"
      >
        A 9:16 video with the authorised voice and burned-in subtitles.
        Subtitles stay inside the safe area for Reels, Shorts and TikTok:{" "}
        {pct(VERTICAL_SAFE_AREA.top)} clear at the top,{" "}
        {pct(VERTICAL_SAFE_AREA.bottom)} at the bottom,{" "}
        {pct(VERTICAL_SAFE_AREA.left)} on the left and{" "}
        {pct(VERTICAL_SAFE_AREA.right)} on the right. Each subtitle is found in
        its frame after rendering and measured.
      </StudioHeader>
      <Notice message={searchText(query.message)} />
      {!profile.authorization ? (
        <p
          className="border-default rounded-control mt-4 border p-3 text-sm"
          role="status"
        >
          The voice is not authorised for this project yet.{" "}
          <Link
            className="underline"
            href={`/app/projects/${projectId}/studios/audio`}
          >
            Record the authorisation
          </Link>
          .
        </p>
      ) : null}
      <Panel title="Render">
        <form
          action={verticalAction.bind(null, projectId)}
          className="grid gap-3"
        >
          <label className="text-sm font-semibold">
            Background video
            <select className={field} defaultValue="" name="background">
              <option value="">A plain test background</option>
              {videos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">
            Subtitles, one per line: start-end text (seconds); the voice reads
            them
            <textarea
              className={field}
              defaultValue={
                "0-2.5 Pão fresco todas as manhãs.\n2.5-5 Fermentação lenta, vinte e quatro horas."
              }
              name="cues"
              rows={4}
            />
          </label>
          <div>
            <button className={primaryButton}>Render vertical video</button>
          </div>
        </form>
      </Panel>
      {runs.length ? (
        <Panel title="Recent">
          <ul className="grid gap-4 md:grid-cols-2">
            {runs.map((run) => (
              <li
                className="border-default rounded-control border p-3"
                key={run.id}
              >
                <p className="font-semibold">{run.summary}</p>
                <p className="text-secondary text-xs">
                  {run.createdAt.toLocaleString("en-GB")}
                </p>
                {run.subjectId ? (
                  <MediaPreview
                    assetId={run.subjectId}
                    label={run.summary}
                    mimeType="video/mp4"
                  />
                ) : null}
                <ul className="mt-2 space-y-1">
                  {run.metadata.checks.map((check) => (
                    <Check key={check.label} ok={check.ok}>
                      {check.label}
                    </Check>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
