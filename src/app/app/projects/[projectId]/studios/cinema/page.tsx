import {
  assembleAction,
  maskAction,
  titleAction,
} from "@/features/studios/cinema-actions";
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
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { listRuns, ownedAssets } from "@/server/studios/studio-runs";

type CinemaRun = { kind: string; checks: { label: string; ok: boolean }[] };

export default async function CinemaPage({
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
  const [videos, audios, runs] = await Promise.all([
    ownedAssets(prisma, { userId, projectId, mimePrefix: "video/" }),
    ownedAssets(prisma, { userId, projectId, mimePrefix: "audio/" }),
    listRuns<CinemaRun>(prisma, { userId, projectId, tool: "cinema", take: 9 }),
  ]);
  const videoSelect = (name: string, label: string) => (
    <label className="text-sm font-semibold">
      {label}
      <select className={field} defaultValue="" name={name}>
        <option value="">Test clip</option>
        {videos.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </select>
    </label>
  );
  const num = (name: string, label: string, value: number, step = 1) => (
    <label className="text-sm font-semibold">
      {label}
      <input
        className={field}
        defaultValue={value}
        name={name}
        step={step}
        type="number"
      />
    </label>
  );
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="20 · 21 · 22"
        projectId={projectId}
        projectName={project.name}
        title="Cinema, effects and motion"
      >
        Renders run here with ffmpeg and are saved to Assets. After each render
        the file is read back frame by frame to check it.
      </StudioHeader>
      <Notice message={searchText(query.message)} />
      <Panel title="Assemble three shots with sound">
        <form
          action={assembleAction.bind(null, projectId)}
          className="grid gap-3 sm:grid-cols-3"
        >
          {[1, 2, 3].map((i) => (
            <div className="grid gap-2" key={i}>
              {videoSelect(`clip${i}`, `Shot ${i}`)}
              {num(`seconds${i}`, "Seconds", [1, 1.6, 1.4][i - 1]!, 0.1)}
            </div>
          ))}
          <label className="text-sm font-semibold sm:col-span-3">
            Sound
            <select className={field} defaultValue="" name="audio">
              <option value="">
                Click track on every cut (to measure sync)
              </option>
              {audios.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <div className="sm:col-span-3">
            <button className={primaryButton}>Assemble</button>
          </div>
        </form>
      </Panel>
      <Panel title="Animated mask">
        <form
          action={maskAction.bind(null, projectId)}
          className="grid gap-3 sm:grid-cols-4"
        >
          <div className="sm:col-span-4">{videoSelect("video", "Video")}</div>
          {num("fromX", "Start x %", 20)}
          {num("fromY", "Start y %", 50)}
          {num("toX", "End x %", 80)}
          {num("toY", "End y %", 50)}
          {num("radius", "Radius %", 15)}
          <label className="text-sm font-semibold">
            Colour
            <input
              className={`${field} h-10`}
              defaultValue="#FF00FF"
              name="colour"
              type="color"
            />
          </label>
          <div className="sm:col-span-4">
            <button className={primaryButton}>Apply mask</button>
          </div>
        </form>
      </Panel>
      <Panel title="Title with depth">
        <form action={titleAction.bind(null, projectId)} className="grid gap-3">
          <label className="text-sm font-semibold">
            Title (up to 24 characters)
            <input
              className={field}
              defaultValue={project.name.slice(0, 24)}
              maxLength={24}
              name="text"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <fieldset
                className="border-default rounded-control grid grid-cols-2 gap-2 border p-2"
                key={i}
              >
                <legend className="px-1 text-sm font-semibold">
                  Keyframe {i + 1}
                </legend>
                {num(`f${i}`, "Frame", [0, 24, 49][i]!)}
                {num(`s${i}`, "Scale", [0.7, 0.85, 1][i]!, 0.1)}
                {num(`x${i}`, "x %", [35, 50, 65][i]!)}
                {num(`y${i}`, "y %", [50, 40, 50][i]!)}
              </fieldset>
            ))}
          </div>
          <div>
            <button className={primaryButton}>Render title</button>
          </div>
        </form>
      </Panel>
      {runs.length ? (
        <Panel title="Recent renders">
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
                  {run.metadata.checks?.map((check) => (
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
