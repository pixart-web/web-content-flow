import { brokenReferences } from "@/domain/storyboard/storyboard";
import {
  createStoryboardAction,
  renderShotAction,
  reorderStoryboardAction,
} from "@/features/studios/storyboard-actions";
import {
  Check,
  field,
  MediaPreview,
  Notice,
  Panel,
  primaryButton,
  searchText,
  secondaryButton,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import {
  getStoryboard,
  listStoryboards,
} from "@/server/studios/storyboard-studio";
import { listRuns } from "@/server/studios/studio-runs";

const SAMPLE = `Morning street (3s)
The bakery door opens at dawn, warm light on wet stones.
Voice: Every loaf starts before sunrise.

Kneading (4s)
Close on hands kneading dough, flour in the air.
Voice: Twenty-four hours of slow fermentation.

Counter (3s)
Match cut: the same hands pass a loaf over the counter.
Voice: Fresh, every morning.`;

export default async function StoryboardPage({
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
  const [boards, scripts, shots] = await Promise.all([
    listStoryboards(prisma, { userId, projectId }),
    prisma.contentItem.findMany({
      where: { projectId, type: "VIDEO_SCRIPT" },
      select: { id: true, title: true },
      take: 30,
    }),
    listRuns<{
      status: string;
      runId: string;
      sceneId: string;
      startedId?: string;
      attempts?: { attempt: number; ok: boolean; error?: string }[];
      storyboardUnchanged?: boolean;
    }>(prisma, { userId, projectId, tool: "shot", take: 40 }),
  ]);
  const runId = searchText(query.run) ?? boards[0]?.id;
  const run = runId
    ? await getStoryboard(prisma, { userId, projectId, runId })
    : null;
  const board = run?.metadata.board;
  const finished = new Set(
    shots.map((shot) => shot.metadata.startedId).filter(Boolean),
  );
  const clipAssets = board
    ? board.cinema.scenes.flatMap((scene) =>
        scene.clips.map((clip) => clip.asset),
      )
    : [];
  const assets = clipAssets.length
    ? await prisma.asset.findMany({
        where: { id: { in: clipAssets }, projectId },
        select: { id: true, mimeType: true },
      })
    : [];
  const broken = board ? brokenReferences(board) : [];
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="18 · 19"
        projectId={projectId}
        projectName={project.name}
        title="Storyboard"
      >
        Turn a script into scenes with stable ids. Reordering keeps every link
        between scenes, and a failed shot leaves the storyboard as it was.
      </StudioHeader>
      <Notice message={searchText(query.message)} />
      <Panel title="New storyboard">
        <form
          action={createStoryboardAction.bind(null, projectId)}
          className="grid gap-3"
        >
          <label className="text-sm font-semibold">
            Title
            <input
              className={field}
              defaultValue="Bakery morning"
              maxLength={120}
              name="title"
            />
          </label>
          {scripts.length ? (
            <label className="text-sm font-semibold">
              From a video script (optional)
              <select className={field} defaultValue="" name="itemId">
                <option value="">— Use the text below —</option>
                {scripts.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="text-sm font-semibold">
            Script: one scene per paragraph; first line is the scene, then the
            picture; “Voice:” for narration
            <textarea
              className={field}
              defaultValue={SAMPLE}
              name="script"
              rows={10}
            />
          </label>
          <div>
            <button className={primaryButton}>Create storyboard</button>
          </div>
        </form>
      </Panel>
      {run && board ? (
        <Panel
          title={`${run.metadata.title} · version from ${run.createdAt.toLocaleString("en-GB")}`}
        >
          <ul className="space-y-1">
            <Check ok={broken.length === 0}>
              {broken.length === 0
                ? "Every scene has a panel and every link points at a scene."
                : broken.join(" ")}
            </Check>
          </ul>
          <p className="text-secondary mt-2 text-xs">
            Fingerprint {run.metadata.hash.slice(0, 12)}
            {run.metadata.note ? ` · ${run.metadata.note}` : ""}
          </p>
          <form action={reorderStoryboardAction.bind(null, projectId, run.id)}>
            <ol className="mt-4 space-y-3">
              {board.cinema.scenes.map((scene, index) => {
                const panel = board.panels[scene.id];
                const clip = scene.clips[0];
                const asset = clip
                  ? assets.find((a) => a.id === clip.asset)
                  : undefined;
                const rendering = shots.some(
                  (shot) =>
                    shot.metadata.status === "rendering" &&
                    shot.metadata.runId === run.id &&
                    shot.metadata.sceneId === scene.id &&
                    !finished.has(shot.id),
                );
                const last = shots.find(
                  (shot) =>
                    shot.metadata.status !== "rendering" &&
                    shot.metadata.sceneId === scene.id,
                );
                return (
                  <li
                    className="border-default rounded-control border p-3"
                    key={scene.id}
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="text-sm font-semibold">
                        Position
                        <input
                          className={`${field} w-20`}
                          defaultValue={index + 1}
                          min={1}
                          name={`pos:${scene.id}`}
                          type="number"
                        />
                      </label>
                      <div>
                        <p className="font-semibold">{scene.title}</p>
                        <p className="text-secondary text-xs">
                          {scene.id} · {panel?.frames ?? 0} frames
                          {panel?.continuesFrom.length
                            ? ` · continues from ${panel.continuesFrom.join(", ")}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <p className="mt-2 text-sm">{panel?.visual}</p>
                    {panel?.voiceOver ? (
                      <p className="text-secondary mt-1 text-sm">
                        Voice: {panel.voiceOver}
                      </p>
                    ) : null}
                    {asset ? (
                      <MediaPreview
                        assetId={asset.id}
                        label={`Shot for ${scene.title}`}
                        mimeType={asset.mimeType}
                      />
                    ) : null}
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <button
                        className={secondaryButton}
                        disabled={rendering}
                        formAction={renderShotAction.bind(
                          null,
                          projectId,
                          run.id,
                          scene.id,
                        )}
                      >
                        {rendering
                          ? "Rendering…"
                          : clip
                            ? "Render again"
                            : "Render shot"}
                      </button>
                      {last?.metadata.attempts ? (
                        <span className="text-secondary text-xs">
                          Last try: {last.metadata.status} after{" "}
                          {last.metadata.attempts.length} attempt(s)
                          {last.metadata.status === "failed"
                            ? ` — ${last.metadata.attempts.at(-1)?.error ?? ""}${last.metadata.storyboardUnchanged ? " · storyboard unchanged" : ""}`
                            : ""}
                        </span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
            <button className={`${primaryButton} mt-4`}>Save new order</button>
          </form>
          <p className="text-secondary mt-3 text-xs">
            Shots render with Wan 2.2 in the local ComfyUI as short previews
            (512×288, 33 frames).
          </p>
        </Panel>
      ) : null}
      {boards.length > 1 ? (
        <Panel title="Versions">
          <ul className="space-y-1 text-sm">
            {boards.map((b) => (
              <li key={b.id}>
                <a className="underline" href={`?run=${b.id}`}>
                  {b.summary}
                </a>{" "}
                <span className="text-secondary">
                  {b.createdAt.toLocaleString("en-GB")}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
