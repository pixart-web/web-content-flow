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
import {
  breakdownAction,
  deliveryAction,
  shortsAction,
  titleCardAction,
} from "@/features/studios/video-tools-actions";
import type { TITLE_CARD_FORMATS } from "@/domain/video-tools/title-card";
import { TITLE_CARD_LIMITS } from "@/domain/video-tools/title-card";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { listRuns, ownedAssets } from "@/server/studios/studio-runs";
import {
  VIDEO_TOOLS_KIND,
  type VideoToolsRun,
} from "@/server/studios/video-tools-studio";
import {
  DELIVERY_PLATFORMS,
  toolStatus,
  videoToolsDir,
} from "@/server/video-tools/video-tools";

const FORMAT_LABELS: Record<keyof typeof TITLE_CARD_FORMATS, string> = {
  square: "Square 1:1 (1080×1080)",
  vertical: "Vertical 9:16 (1080×1920)",
  landscape: "Landscape 16:9 (1920×1080)",
};

function VideoSelect({ videos }: { videos: { id: string; name: string }[] }) {
  return (
    <label className="text-sm font-semibold">
      Video from this project
      <select className={field} name="video" required>
        {videos.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export default async function VideoToolsPage({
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
  const tools = toolStatus();
  const ready = Object.fromEntries(tools.map((t) => [t.id, t.ready]));
  const [videos, runs] = await Promise.all([
    ownedAssets(prisma, { ...owner, mimePrefix: "video/" }),
    listRuns<VideoToolsRun>(prisma, {
      ...owner,
      tool: VIDEO_TOOLS_KIND,
      take: 8,
    }),
  ]);
  const ids = [...new Set(runs.flatMap((run) => run.metadata.assetIds ?? []))];
  const media = ids.length
    ? await prisma.asset.findMany({
        where: { id: { in: ids }, projectId, project: { userId } },
        select: { id: true, mimeType: true, name: true },
      })
    : [];
  const byId = new Map(media.map((asset) => [asset.id, asset]));
  const noVideos = (
    <p className="text-secondary text-sm">
      Add a video to this project first (Assets, or render one in another
      studio).
    </p>
  );
  const notInstalled = (name: string) => (
    <p className="text-secondary text-sm" role="status">
      {name} is not installed on this computer.
    </p>
  );
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="18 · 22 · 34 · 35"
        projectId={projectId}
        projectName={project.name}
        title="Video tools"
      >
        Free, open-source video tools that run on this computer as separate
        programs: no account, no API key and nothing sent to a cloud service.
        They are optional; each form works once its tool is installed.
      </StudioHeader>
      <Notice message={searchText(query.message)} />
      <Panel title="Installed tools">
        {!videoToolsDir() ? (
          <p className="text-sm" role="status">
            Not set up: set <code>VIDEO_TOOLS_DIR</code> to the folder with the
            tools (docs/technical/64-video-tools.md).
          </p>
        ) : null}
        <ul className="grid gap-2 md:grid-cols-2">
          {tools.map((tool) => (
            <Check key={tool.id} ok={tool.ready}>
              <span className="font-semibold">{tool.name}</span> ({tool.licence}
              ) · {tool.ready ? "ready" : "not installed"}. {tool.use}
            </Check>
          ))}
        </ul>
      </Panel>
      <Panel title="Animated title card · HyperFrames">
        {ready.hyperframes ? (
          <form
            action={titleCardAction.bind(null, projectId)}
            className="grid gap-3 md:grid-cols-2"
          >
            <label className="text-sm font-semibold md:col-span-2">
              Title
              <input
                className={field}
                defaultValue="Pão fresco todas as manhãs"
                maxLength={TITLE_CARD_LIMITS.title}
                name="title"
                required
              />
            </label>
            <label className="text-sm font-semibold md:col-span-2">
              Subtitle (optional)
              <input
                className={field}
                defaultValue="Fermentação lenta, vinte e quatro horas"
                maxLength={TITLE_CARD_LIMITS.subtitle}
                name="subtitle"
              />
            </label>
            <label className="text-sm font-semibold">
              Format
              <select className={field} defaultValue="vertical" name="format">
                {Object.entries(FORMAT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold">
              Seconds
              <input
                className={field}
                defaultValue={4}
                max={TITLE_CARD_LIMITS.maxSeconds}
                min={TITLE_CARD_LIMITS.minSeconds}
                name="seconds"
                step={0.5}
                type="number"
              />
            </label>
            <p className="text-secondary text-sm md:col-span-2">
              Colours and fonts come from the project&apos;s brand kit.
            </p>
            <div>
              <button className={primaryButton}>Render title card</button>
            </div>
          </form>
        ) : (
          notInstalled("HyperFrames")
        )}
      </Panel>
      <Panel title="Shorts from a long video · AutoClip">
        {!ready.autoclip ? (
          notInstalled("AutoClip")
        ) : videos.length ? (
          <form
            action={shortsAction.bind(null, projectId)}
            className="grid gap-3"
          >
            <VideoSelect videos={videos} />
            <p className="text-secondary text-sm">
              Transcribed with local Whisper; the best moments are picked by the
              local Ollama model and exported as 9:16 clips with burned-in
              captions. A long video takes several minutes.
            </p>
            <div>
              <button className={primaryButton}>Make shorts</button>
            </div>
          </form>
        ) : (
          noVideos
        )}
      </Panel>
      <Panel title="Shot-by-shot breakdown · REA Video">
        {!ready.rea ? (
          notInstalled("REA Video")
        ) : videos.length ? (
          <form
            action={breakdownAction.bind(null, projectId)}
            className="grid gap-3"
          >
            <VideoSelect videos={videos} />
            <p className="text-secondary text-sm">
              Finds each cut and says how each shot was likely made (filmed,
              rendered by code, still image with motion), from the pixels only.
              Use it to plan a storyboard from a reference.
            </p>
            <div>
              <button className={primaryButton}>Break it down</button>
            </div>
          </form>
        ) : (
          noVideos
        )}
      </Panel>
      <Panel title="Delivery check · ffmpeg-skill">
        {!ready.ffmpegSkill ? (
          notInstalled("ffmpeg-skill")
        ) : videos.length ? (
          <form
            action={deliveryAction.bind(null, projectId)}
            className="grid gap-3 md:grid-cols-2"
          >
            <VideoSelect videos={videos} />
            <label className="text-sm font-semibold">
              Platform
              <select className={field} defaultValue="shorts" name="platform">
                {DELIVERY_PLATFORMS.map((platform) => (
                  <option key={platform} value={platform}>
                    {platform}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <button className={primaryButton}>Check delivery</button>
            </div>
          </form>
        ) : (
          noVideos
        )}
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
                {run.metadata.tool !== "delivery"
                  ? (run.metadata.assetIds ?? []).map((id) => {
                      const asset = byId.get(id);
                      return asset ? (
                        <MediaPreview
                          assetId={id}
                          key={id}
                          label={asset.name}
                          mimeType={asset.mimeType}
                        />
                      ) : null;
                    })
                  : null}
                <ul className="mt-2 space-y-1">
                  {run.metadata.checks.map((check) => (
                    <Check key={check.label} ok={check.ok}>
                      {check.label}
                    </Check>
                  ))}
                </ul>
                {run.metadata.shots?.length ? (
                  <table className="mt-2 w-full text-left text-xs">
                    <caption className="sr-only">Shots</caption>
                    <thead>
                      <tr>
                        <th scope="col">Shot</th>
                        <th scope="col">From</th>
                        <th scope="col">To</th>
                        <th scope="col">Likely made as</th>
                      </tr>
                    </thead>
                    <tbody>
                      {run.metadata.shots.map((shot) => (
                        <tr key={shot.id}>
                          <td>{shot.id.replace("shot_", "")}</td>
                          <td>{shot.start.toFixed(2)} s</td>
                          <td>{shot.end.toFixed(2)} s</td>
                          <td>{shot.kind}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : null}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
