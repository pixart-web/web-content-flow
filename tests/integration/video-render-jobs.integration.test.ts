import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaPg } from "@prisma/adapter-pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";
import { RenderRequestSchema } from "../../src/domain/video-render/render-options";
import {
  createOwnProject,
  type OwnProject,
} from "../support/own-project-fixture";

vi.mock("server-only", () => ({}));

const mediaDir = mkdtempSync(join(tmpdir(), "render-media-"));
process.env.MEDIA_DIR = mediaDir;

import {
  cancelRender,
  createRender,
  driveRender,
  resumeRenders,
} from "../../src/server/video/video-render-service";

// Fase 04 (doc 61): cancel a task and restart the queue without duplicating
// results, for video renders. ComfyUI is a fake HTTP server on 127.0.0.1;
// nothing leaves this computer.

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

type Hook = (promptId: string) => Promise<void> | void;
const fake = {
  submits: 0,
  polls: new Map<string, number>(),
  onSubmit: (() => undefined) as Hook,
  onHistory: (() => undefined) as Hook,
};
let server: Server;
let own: OwnProject;
let itemId: string;

const done = (id: string) => ({
  [id]: {
    status: { status_str: "success", completed: true },
    outputs: {
      "9": {
        videos: [{ filename: "clip.mp4", subfolder: "", type: "output" }],
      },
    },
  },
});

function renderFiles(): string[] {
  try {
    return readdirSync(join(mediaDir, "renders", own.projectId));
  } catch {
    return [];
  }
}

const request = RenderRequestSchema.parse({
  provider: "comfyui",
  clipKey: "scene-1",
  label: "Scene 1",
  prompt: "A cork oak forest at dawn, slow dolly shot.",
  durationSeconds: 5,
});

async function queuedRow(status = "QUEUED", providerTaskId?: string) {
  return prisma.videoRender.create({
    data: {
      projectId: own.projectId,
      contentItemId: itemId,
      actorUserId: own.userId,
      provider: "comfyui",
      model: "test",
      label: "Scene 1",
      prompt: request.prompt,
      params: {
        clipKey: "scene-1",
        durationSeconds: 5,
        ratio: "9:16",
        resolution: "768P",
        generateAudio: false,
        quality: "draft",
      },
      status,
      providerTaskId: providerTaskId ?? null,
    },
  });
}

async function settled(id: string) {
  for (let i = 0; i < 100; i += 1) {
    const row = await prisma.videoRender.findUniqueOrThrow({ where: { id } });
    if (!["QUEUED", "RUNNING"].includes(row.status)) return row;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("The render did not settle.");
}

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://fake");
    const reply = (body: unknown) => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(body));
    };
    void (async () => {
      if (req.method === "POST" && url.pathname === "/prompt") {
        fake.submits += 1;
        const id = `prompt-${fake.submits}`;
        await fake.onSubmit(id);
        return reply({ prompt_id: id });
      }
      if (url.pathname.startsWith("/history/")) {
        const id = decodeURIComponent(url.pathname.slice("/history/".length));
        fake.polls.set(id, (fake.polls.get(id) ?? 0) + 1);
        await fake.onHistory(id);
        return reply(done(id));
      }
      if (url.pathname === "/view") {
        res.setHeader("Content-Type", "video/mp4");
        return res.end(Buffer.from("fake mp4 bytes"));
      }
      res.statusCode = 404;
      res.end();
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  own = await createOwnProject(prisma, "vrj");
  await prisma.userIntegration.create({
    data: {
      userId: own.userId,
      provider: "comfyui",
      config: { baseUrl: `http://127.0.0.1:${port}/` },
    },
  });
  const brand = await prisma.project.findUniqueOrThrow({
    where: { id: own.projectId },
    select: { currentBrandProfileVersionId: true },
  });
  const item = await prisma.contentItem.create({
    data: {
      projectId: own.projectId,
      module: "VIDEO",
      type: "SHORT_VIDEO",
      title: "Cork forest",
      sourceBrandProfileVersionId: brand.currentBrandProfileVersionId!,
    },
  });
  itemId = item.id;
});

beforeEach(async () => {
  fake.submits = 0;
  fake.polls.clear();
  fake.onSubmit = () => undefined;
  fake.onHistory = () => undefined;
  await prisma.videoRender.deleteMany({ where: { projectId: own.projectId } });
  rmSync(join(mediaDir, "renders"), { recursive: true, force: true });
});

afterAll(async () => {
  await own.remove();
  await prisma.$disconnect();
  await new Promise((resolve) => server.close(resolve));
});

describe("video renders follow the Job contract", () => {
  it("makes one render and one provider task from a repeated request", async () => {
    const requestId = "6f1c0d8e-7a7b-4c2e-9d44-3f2b1a0c9e11";
    const results = await Promise.all(
      [1, 2].map(() =>
        createRender(prisma, {
          userId: own.userId,
          itemId,
          request,
          requestId,
        }),
      ),
    );
    const ids = results.map((result) => (result.ok ? result.value.id : null));
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[0]);
    expect(results.filter((r) => r.ok && r.value.repeated)).toHaveLength(1);

    const row = await settled(ids[0]!);
    expect(row.status).toBe("SUCCEEDED");
    expect(fake.submits).toBe(1);
    expect(renderFiles()).toEqual([`${row.id}.mp4`]);
    expect(
      await prisma.videoRender.count({ where: { projectId: own.projectId } }),
    ).toBe(1);

    // A new form (new id) is a new render on purpose.
    const again = await createRender(prisma, {
      userId: own.userId,
      itemId,
      request,
      requestId: "0b7d2c55-1f0e-4f6a-8a1c-2e9d7b3c4a50",
    });
    expect(again.ok && again.value.id).not.toBe(ids[0]);
    await settled(again.ok ? again.value.id : "");
  });

  it("keeps a render cancelled when the provider finishes at the same moment", async () => {
    const row = await queuedRow();
    fake.onHistory = () =>
      cancelRender(prisma, { userId: own.userId, renderId: row.id });
    await driveRender(prisma, row.id);

    const after = await prisma.videoRender.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(after.status).toBe("CANCELLED");
    expect(after.outputFile).toBeNull();
    expect(renderFiles()).toEqual([]);
  });

  it("stops a render cancelled while it was being submitted", async () => {
    const row = await queuedRow();
    fake.onSubmit = () =>
      cancelRender(prisma, { userId: own.userId, renderId: row.id });
    await driveRender(prisma, row.id);

    const after = await prisma.videoRender.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(after.status).toBe("CANCELLED");
    expect(after.providerTaskId).toBe("prompt-1");
    expect(fake.polls.size).toBe(0);
    expect(renderFiles()).toEqual([]);
  });

  it("restarts the queue without resubmitting, duplicating or reviving cancelled renders", async () => {
    const running = await queuedRow("RUNNING", "prompt-earlier");
    const cancelled = await queuedRow("CANCELLED", "prompt-cancelled");

    // Two restarts at once (e.g. two page loads) drive the render once.
    await Promise.all([
      driveRender(prisma, running.id),
      driveRender(prisma, running.id),
    ]);
    await resumeRenders(prisma, own.projectId);
    await new Promise((resolve) => setTimeout(resolve, 200));

    const after = await prisma.videoRender.findUniqueOrThrow({
      where: { id: running.id },
    });
    expect(after.status).toBe("SUCCEEDED");
    expect(fake.submits).toBe(0);
    expect(fake.polls.get("prompt-earlier")).toBe(1);
    expect(renderFiles()).toEqual([`${running.id}.mp4`]);
    expect(fake.polls.has("prompt-cancelled")).toBe(false);
    expect(
      (
        await prisma.videoRender.findUniqueOrThrow({
          where: { id: cancelled.id },
        })
      ).status,
    ).toBe("CANCELLED");
  });
});
