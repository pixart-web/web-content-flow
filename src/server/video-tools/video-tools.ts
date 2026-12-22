import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

import {
  parseAutoclipExport,
  parseAutoclipRun,
  parseBreakdown,
  parseDeliveryCheck,
} from "@/domain/video-tools/parsers";

// Optional local video tools, installed outside the app in VIDEO_TOOLS_DIR
// (see docs/technical/64-video-tools.md). Each is a free, open-source
// program run as a separate process: nothing here imports their code, and
// with VIDEO_TOOLS_DIR unset the app works as before.
//
//   hyperframes-cli/  HyperFrames CLI (Apache-2.0): HTML and CSS to MP4
//   autoclip/         AutoClip (MIT): long video to short clips, local Whisper
//   rea-video/        REA Video (Apache-2.0): offline shot-by-shot breakdown
//   ffmpeg-skill/     ffmpeg-skill (MIT): delivery checks per platform
//   bin/              ffmpeg with libass (subtitles) and ffprobe for them

const exec = promisify(execFile);
const MB = 1024 * 1024;

export const videoToolsDir = () => process.env.VIDEO_TOOLS_DIR?.trim() || "";

export type ToolId = "hyperframes" | "autoclip" | "rea" | "ffmpegSkill";

export const TOOL_INFO: Record<
  ToolId,
  { name: string; licence: string; use: string }
> = {
  hyperframes: {
    name: "HyperFrames",
    licence: "Apache-2.0",
    use: "Animated title cards from the brand kit (HTML and CSS to MP4).",
  },
  autoclip: {
    name: "AutoClip",
    licence: "MIT",
    use: "Long video to short vertical clips with captions, using local Whisper and Ollama.",
  },
  rea: {
    name: "REA Video",
    licence: "Apache-2.0",
    use: "Shot-by-shot breakdown of a reference video, offline.",
  },
  ffmpegSkill: {
    name: "ffmpeg-skill",
    licence: "MIT",
    use: "Delivery checks for Reels, Shorts, TikTok and YouTube.",
  },
};

function paths(root: string) {
  return {
    hyperframes: join(root, "hyperframes-cli/node_modules/.bin/hyperframes"),
    autoclip: join(root, "autoclip/.venv/bin/autoclip"),
    rea: join(root, "rea-video/.venv/bin/rea-video"),
    ffmpegSkill: join(root, "ffmpeg-skill/scripts/check.py"),
    bin: join(root, "bin"),
    data: join(root, "data"),
  };
}

export function toolStatus() {
  const root = videoToolsDir();
  const p = root ? paths(root) : null;
  return (Object.keys(TOOL_INFO) as ToolId[]).map((id) => ({
    id,
    ...TOOL_INFO[id],
    ready: !!p && existsSync(/*turbopackIgnore: true*/ p[id]),
  }));
}

export const toolReady = (id: ToolId) =>
  toolStatus().find((tool) => tool.id === id)?.ready ?? false;

// The tools get a clean environment: the app's own keys and settings
// (OPENAI_API_KEY, DATABASE_URL, proxies…) must not reach them, and some
// read OPENAI_* variables in place of their own settings.
const PASSED_ENV = ["HOME", "USER", "LANG", "LC_ALL", "TMPDIR", "TZ", "SHELL"];

function toolEnv(root: string) {
  const p = paths(root);
  const base = Object.fromEntries(
    PASSED_ENV.filter((name) => process.env[name]).map((name) => [
      name,
      process.env[name]!,
    ]),
  );
  return {
    ...base,
    // The tools' ffmpeg (with libass) comes first; Homebrew after it.
    PATH: [p.bin, "/opt/homebrew/bin", "/usr/local/bin", process.env.PATH]
      .filter(Boolean)
      .join(":"),
    HYPERFRAMES_NO_TELEMETRY: "1",
    HYPERFRAMES_SKIP_SKILLS: "1",
    DO_NOT_TRACK: "1",
    AUTOCLIP_DATA_DIR: join(p.data, "autoclip"),
    AUTOCLIP_FFMPEG_PATH: join(p.bin, "ffmpeg"),
    AUTOCLIP_FFPROBE_PATH: join(p.bin, "ffprobe"),
    AUTOCLIP_WHISPER_MODEL_SOURCE: "huggingface",
    REA_VIDEO_HOME: join(p.data, "rea-video"),
    REA_VIDEO_MODELS: join(p.data, "rea-video/models"),
  } as unknown as NodeJS.ProcessEnv;
}

function ready(id: ToolId) {
  const root = videoToolsDir();
  if (!root)
    throw new Error(
      "The video tools are not set up: set VIDEO_TOOLS_DIR (docs/technical/64-video-tools.md).",
    );
  const p = paths(root);
  if (!existsSync(/*turbopackIgnore: true*/ p[id]))
    throw new Error(`${TOOL_INFO[id].name} is not installed in ${root}.`);
  return { root, p, env: toolEnv(root) };
}

// A tool's own error message is short and safe to show; stack traces are not.
function failure(name: string, error: unknown): never {
  const err = error as { stdout?: string; stderr?: string; message?: string };
  const text = `${err.stdout ?? ""}\n${err.stderr ?? ""}`;
  const json = text.match(/\{[^{}]*"error"\s*:\s*"([^"]{1,300})"/);
  const code = text.match(/"error_code"\s*:\s*"([\w.-]{1,60})"/)?.[1];
  const line = json?.[1] ?? text.trim().split("\n").pop() ?? err.message;
  // AutoClip writes its messages in Chinese: give the code instead.
  if (line && /[\u3400-\u9fff]/.test(line))
    throw new Error(
      `${name} refused the video (${code ?? "error"}). Its own log has the details.`,
    );
  throw new Error(`${name} failed: ${(line ?? "unknown error").slice(0, 300)}`);
}

// Fase 34/22: an animated title card. The composition is written into a
// scratch project and rendered by the HyperFrames CLI.
export async function renderTitleCard(input: {
  html: string;
  dir: string;
  output: string;
}) {
  const { p, env } = ready("hyperframes");
  const project = join(input.dir, "card");
  await mkdir(project, { recursive: true });
  await writeFile(join(project, "index.html"), input.html);
  await writeFile(
    join(project, "hyperframes.json"),
    JSON.stringify({ paths: { assets: "assets" }, media: { autoProxy: true } }),
  );
  await writeFile(
    join(project, "meta.json"),
    JSON.stringify({ id: "wcf-title-card", name: "wcf-title-card" }),
  );
  try {
    await exec(
      p.hyperframes,
      ["render", "-o", input.output, "-q", "standard", "--fps", "30"],
      { cwd: project, env, timeout: 180_000, maxBuffer: 8 * MB },
    );
  } catch (error) {
    failure("HyperFrames", error);
  }
  if (!existsSync(/*turbopackIgnore: true*/ input.output))
    throw new Error("HyperFrames did not write the video.");
  return input.output;
}

// Fase 35: clips from a long video. AutoClip transcribes with local Whisper
// and picks the moments with the local Ollama model set in its settings,
// then exports each clip as a 9:16 Short with burned-in captions (its own
// titles are left off: they come out in its default language).
export async function autoclipShorts(input: {
  video: string;
  name: string;
  dir: string;
}) {
  const { p, env } = ready("autoclip");
  let runOut: string;
  try {
    ({ stdout: runOut } = await exec(
      p.autoclip,
      ["run", input.video, "--name", input.name, "--copy", "--no-db", "--json"],
      { env, timeout: 3_600_000, maxBuffer: 32 * MB },
    ));
  } catch (error) {
    failure("AutoClip", error);
  }
  const run = parseAutoclipRun(runOut);
  if (!run.ok) throw new Error(`AutoClip: ${run.error}`);
  if (!run.clips.length) return { ...run, files: [] as string[] };
  let exportOut: string;
  try {
    ({ stdout: exportOut } = await exec(
      p.autoclip,
      ["export", run.projectId, "--preset", "shorts", "--no-title", "--json"],
      { env, timeout: 1_800_000, maxBuffer: 32 * MB },
    ));
  } catch (error) {
    failure("AutoClip export", error);
  }
  const exported = parseAutoclipExport(exportOut);
  const files: string[] = [];
  for (const [index, file] of exported.files.entries()) {
    const target = join(input.dir, `short-${index + 1}.mp4`);
    await copyFile(file, target);
    files.push(target);
  }
  return { ...run, files };
}

// Fase 18: a reference video broken down shot by shot, offline (no VLM).
export async function breakDown(input: { video: string; dir: string }) {
  const { p, env } = ready("rea");
  const out = join(input.dir, "rea");
  try {
    await exec(p.rea, ["--lang", "en", "decompose", input.video, "-o", out], {
      env,
      timeout: 1_800_000,
      maxBuffer: 32 * MB,
    });
  } catch (error) {
    failure("REA Video", error);
  }
  const breakdown = parseBreakdown(
    await readFile(join(out, "breakdown.json"), "utf8"),
  );
  const storyboard = (await readdir(out)).includes("storyboard.jpg")
    ? join(out, "storyboard.jpg")
    : null;
  return { ...breakdown, storyboard };
}

export const DELIVERY_PLATFORMS = [
  "shorts",
  "reels",
  "tiktok",
  "youtube",
  "linkedin",
] as const;
export type DeliveryPlatform = (typeof DELIVERY_PLATFORMS)[number];

// Fase 35/40: a finished video measured against a platform's rules. The
// check exits non-zero when something fails, with the JSON still on stdout.
export async function deliveryCheck(input: {
  video: string;
  platform: DeliveryPlatform;
}) {
  const { p, env } = ready("ffmpegSkill");
  let stdout = "";
  try {
    ({ stdout } = await exec(
      "python3",
      [p.ffmpegSkill, input.video, "--platform", input.platform, "--json"],
      { env, timeout: 300_000, maxBuffer: 8 * MB },
    ));
  } catch (error) {
    stdout = (error as { stdout?: string }).stdout ?? "";
    if (!stdout.trim()) failure("ffmpeg-skill", error);
  }
  return parseDeliveryCheck(stdout);
}
