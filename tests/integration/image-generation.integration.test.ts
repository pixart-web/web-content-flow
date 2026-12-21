import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaPg } from "@prisma/adapter-pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";

vi.mock("server-only", () => ({}));
process.env.MEDIA_DIR = mkdtempSync(join(tmpdir(), "image-gen-"));

import {
  generateImage,
  listGeneratedImages,
} from "../../src/server/image-generation/image-generation-service";

// Fase 12 (doc 61): generate locally and reopen the history with model,
// parameters and image. A stand-in ComfyUI on loopback here; the real
// model is proven with WCF_REAL_COMFYUI=1 (see the report).

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});
const OWNER = "ig-owner";
const PROJECT = "ig-project";
const real = process.env.WCF_REAL_COMFYUI === "1";

let server: Server;
let baseUrl = "";
const received: unknown[] = [];
let png: Buffer;

beforeAll(async () => {
  png = await sharp({
    create: { width: 64, height: 64, channels: 3, background: "#F97316" },
  })
    .png()
    .toBuffer();
  server = createServer((req, res) => {
    if (req.url === "/system_stats")
      return res.end(
        JSON.stringify({
          system: { comfyui_version: "0.46.0" },
          devices: [{ name: "mps" }],
        }),
      );
    if (req.url === "/prompt" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        received.push(JSON.parse(body));
        res.end(JSON.stringify({ prompt_id: `p${received.length}` }));
      });
      return;
    }
    if (req.url?.startsWith("/history/"))
      return res.end(
        JSON.stringify({
          [req.url.slice(9)]: {
            status: { completed: true, status_str: "success" },
            outputs: {
              "13": {
                images: [
                  { filename: "a.png", subfolder: "wcf", type: "output" },
                ],
              },
            },
          },
        }),
      );
    if (req.url?.startsWith("/view")) return res.end(png);
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = real
    ? "http://127.0.0.1:8188"
    : `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await prisma.project.deleteMany({ where: { userId: OWNER } });
  await prisma.user.deleteMany({ where: { id: OWNER } });
  await prisma.user.create({
    data: { id: OWNER, email: "ig-owner@example.test" },
  });
  await prisma.project.create({
    data: {
      id: PROJECT,
      userId: OWNER,
      name: "Gen",
      brandName: "Gen",
      type: "Business",
      status: "ACTIVE",
    },
  });
});
afterAll(async () => {
  server.close();
  await prisma.project.deleteMany({ where: { userId: OWNER } });
  await prisma.user.deleteMany({ where: { id: OWNER } });
  await prisma.$disconnect();
});

describe("local image generation (fase 12)", () => {
  it(
    "generates an image and reopens it from the history with model and parameters",
    async () => {
      const result = await generateImage(prisma, {
        userId: OWNER,
        projectId: PROJECT,
        params: {
          prompt: "A loaf of sourdough bread on a wooden table, morning light",
          size: "small",
          seed: 1234,
        },
        baseUrl,
      });
      expect(result.ok, result.ok ? "" : result.message).toBe(true);
      if (!result.ok) return;
      if (!real) {
        const workflow = (
          received[0] as {
            prompt: Record<
              string,
              { class_type: string; inputs: Record<string, unknown> }
            >;
          }
        ).prompt;
        expect(workflow["1"]!.inputs.unet_name).toBe(
          "flux-2-klein-4b-fp8.safetensors",
        );
        expect(workflow["9"]!.inputs.noise_seed).toBe(1234);
        expect(workflow["8"]!.inputs).toEqual({
          steps: 4,
          width: 512,
          height: 512,
        });
      }
      const history = await listGeneratedImages(prisma, {
        userId: OWNER,
        projectId: PROJECT,
      });
      expect(history).toHaveLength(1);
      const [entry] = history;
      expect(entry!.asset?.id).toBe(result.assetId);
      expect(entry!.record).toMatchObject({
        model: "flux2-klein-4b-fp8",
        licence: "Apache-2.0",
        prompt: "A loaf of sourdough bread on a wooden table, morning light",
        size: "small",
        width: 512,
        height: 512,
        steps: 4,
        seed: 1234,
      });
      expect(entry!.asset?.sha256).toBe(entry!.record.sha256);
      expect(entry!.edited).toBe(false);
      const meta = await sharp(
        (await import("node:fs")).readFileSync(
          (await import("../../src/server/video/media-store")).mediaPath(
            (
              await prisma.asset.findUniqueOrThrow({
                where: { id: result.assetId },
              })
            ).storagePath,
          ),
        ),
      ).metadata();
      expect(meta.format).toBe("png");
      if (real) expect([meta.width, meta.height]).toEqual([512, 512]);
    },
    real ? 600_000 : 30_000,
  );

  it("keeps history per account and refuses when ComfyUI is down", async () => {
    expect(
      await listGeneratedImages(prisma, {
        userId: "someone-else",
        projectId: PROJECT,
      }),
    ).toEqual([]);
    const down = await generateImage(prisma, {
      userId: OWNER,
      projectId: PROJECT,
      params: { prompt: "bread" },
      baseUrl: "http://127.0.0.1:9",
    });
    expect(down.ok).toBe(false);
  });
});
