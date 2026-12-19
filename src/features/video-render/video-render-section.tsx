import { randomUUID } from "node:crypto";

import Link from "next/link";

import { clipPromptsFor } from "@/domain/video-render/render-prompts";
import { getPrisma } from "@/server/db/prisma";
import { comfyStatus } from "@/server/video/comfyui-client";
import { resumeRenders } from "@/server/video/video-render-service";
import { getVideoSettings } from "@/server/video/video-settings";

import { assemblyPlan } from "@/domain/video-render/assembly";
import { findFfmpeg } from "@/server/video/assembly-service";

import { AssembleForm } from "./assemble-form";
import { AutoRefresh } from "./auto-refresh";
import {
  assembleVideoAction,
  cancelRenderAction,
  checkRenderAgainAction,
  createRenderAction,
  deleteRenderAction,
} from "./render-actions";
import { RenderForm } from "./render-form";

const STATUS: Record<string, string> = {
  QUEUED: "Queued",
  RUNNING: "Rendering",
  SUCCEEDED: "Ready",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

// Video Studio: render the clips of a script with ComfyUI (local) or MiniMax
// H3 (cloud, opt-in). Each clip is one scene, a few seconds long.
export async function VideoRenderSection({
  userId,
  projectId,
  itemId,
  snapshot,
}: {
  userId: string;
  projectId: string;
  itemId: string;
  snapshot: unknown;
}) {
  const prisma = getPrisma();
  const brand = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      currentBrandProfileVersion: { select: { snapshot: true } },
    },
  });
  const style = (
    brand?.currentBrandProfileVersion?.snapshot as
      { reusableImagePrompt?: string } | undefined
  )?.reusableImagePrompt;
  const clips = clipPromptsFor(snapshot, style?.slice(0, 400));
  if (clips.length === 0) return null;
  await resumeRenders(prisma, projectId);
  const [settings, renders] = await Promise.all([
    getVideoSettings(prisma, userId),
    prisma.videoRender.findMany({
      where: { contentItemId: itemId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);
  const [comfy, ffmpeg, audio] = await Promise.all([
    comfyStatus(settings.comfy.baseUrl),
    findFfmpeg(),
    prisma.asset.findMany({
      where: { projectId, mimeType: { startsWith: "audio/" } },
      select: { id: true, name: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  const plan = assemblyPlan(clips, renders);
  const running = renders.some((render) =>
    ["QUEUED", "RUNNING"].includes(render.status),
  );
  return (
    <section
      aria-labelledby="video-render"
      className="border-default bg-surface rounded-card border p-5"
    >
      <AutoRefresh active={running} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-semibold" id="video-render">
          Render video clips
        </h2>
        <Link
          className="text-link text-sm font-semibold underline"
          href="/app/settings/video"
        >
          Video settings
        </Link>
      </div>
      <p className="text-secondary mt-1 text-sm">
        Each scene becomes a clip of 4–15 seconds. Spoken text and on-screen
        text stay in the script for the edit.
      </p>
      <RenderForm
        action={createRenderAction.bind(null, { projectId, itemId })}
        clips={clips}
        comfyNote={
          comfy.ok
            ? `ComfyUI is running${comfy.device ? ` (${comfy.device})` : ""}. Workflow: ${settings.comfy.workflowName}.`
            : `${comfy.error} Install and start ComfyUI, then choose a workflow in Settings → Video.`
        }
        comfyReady={comfy.ok}
        defaultModel={settings.minimax.model}
        miniMaxReady={settings.minimax.configured}
        requestId={randomUUID()}
      />
      {plan.planned.length > 0 ? (
        <AssembleForm
          action={assembleVideoAction.bind(null, { projectId, itemId })}
          audio={audio}
          note={
            !ffmpeg
              ? "Joining clips needs ffmpeg on this computer (for example: brew install ffmpeg)."
              : `Joins ${plan.planned.length} rendered clip(s) in script order${plan.missing.length ? ` (not rendered yet: ${plan.missing.join(", ")})` : ""}. Subtitles are ${ffmpeg.burn ? "burned into the picture" : "added as a subtitle track (this ffmpeg cannot burn them in)"}.`
          }
          ready={Boolean(ffmpeg)}
          requestId={randomUUID()}
        />
      ) : null}
      {renders.length > 0 ? (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {renders.map((render) => (
            <li
              className="border-default rounded-card border p-3"
              key={render.id}
            >
              <p className="text-secondary text-xs">
                {render.provider === "minimax"
                  ? "MiniMax"
                  : render.provider === "ffmpeg"
                    ? "Assembled on this computer"
                    : "ComfyUI"}
                {render.provider === "ffmpeg" ? "" : ` · ${render.model}`}
                {render.estimatedCostUsd
                  ? ` · ≈ US$ ${render.estimatedCostUsd.toFixed(3)}`
                  : ""}
              </p>
              <p className="font-semibold">
                {render.label}{" "}
                <span className="text-secondary text-sm font-normal">
                  · {STATUS[render.status] ?? render.status}
                </span>
              </p>
              {render.status === "SUCCEEDED" ? (
                <video
                  className="rounded-control mt-2 aspect-[9/16] max-h-80 w-full bg-black object-contain"
                  controls
                  preload="metadata"
                  src={`/app/media/renders/${render.id}`}
                />
              ) : null}
              {render.errorMessage ? (
                <p className="text-error mt-2 text-sm">{render.errorMessage}</p>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-2">
                {render.status === "SUCCEEDED" ? (
                  <a
                    className="border-strong rounded-control inline-flex min-h-9 items-center border px-3 text-xs font-semibold"
                    href={`/app/media/renders/${render.id}?download=1`}
                  >
                    Download
                  </a>
                ) : null}
                {["QUEUED", "RUNNING"].includes(render.status) ? (
                  <form
                    action={cancelRenderAction.bind(null, projectId, render.id)}
                  >
                    <button className="border-strong rounded-control min-h-9 border px-3 text-xs font-semibold">
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    {render.status === "FAILED" && render.providerTaskId ? (
                      <form
                        action={checkRenderAgainAction.bind(
                          null,
                          projectId,
                          render.id,
                        )}
                      >
                        <button className="border-strong rounded-control min-h-9 border px-3 text-xs font-semibold">
                          Check again
                        </button>
                      </form>
                    ) : null}
                    <form
                      action={deleteRenderAction.bind(
                        null,
                        projectId,
                        render.id,
                      )}
                    >
                      <button className="border-strong rounded-control min-h-9 border px-3 text-xs font-semibold">
                        Delete
                      </button>
                    </form>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
