import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";

vi.mock("server-only", () => ({}));

import { BrandProfileSchema } from "../../src/domain/brand-profile/brand-profile-schema";
import {
  FORMATS,
  layoutComposition,
  renderCompositionSvg,
} from "../../src/domain/graphic/composition";
import { MockProvider } from "../../src/server/ai/providers/mock-provider";
import { loadBrandKit } from "../../src/server/graphic/brand-kit-service";
import {
  createProfileVersion,
  restoreProfileVersion,
} from "../../src/server/services/brand-profile-service";
import { validBrief } from "../fixtures/phase-2";

// Fase 10 (doc 61): apply colours, fonts and logo to two formats, then
// restore the previous version.

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});
const OWNER = "bk-owner";
const PROJECT = "bk-project";

async function profileWith(primary: string, heading: string) {
  const generated = await new MockProvider().generateStructured(
    {
      input: validBrief,
      requestId: `bk-${primary}`,
      model: "mock-brand-profile-v1",
      promptVersion: "brand-profile-1.0",
      schemaVersion: "1.0",
      timeoutMs: 1000,
    },
    BrandProfileSchema,
  );
  return BrandProfileSchema.parse({
    ...generated.data,
    colorPalette: [
      { name: "Main", hex: primary, role: "Primary" },
      { name: "Paper", hex: "#FFFFFF", role: "Background" },
    ],
    typographyRecommendations: [`Headings: ${heading}`, "Body: Inter"],
  });
}

const render = async () => {
  const loaded = (await loadBrandKit(prisma, {
    userId: OWNER,
    projectId: PROJECT,
  }))!;
  return [FORMATS.square, FORMATS.story].map((format) =>
    renderCompositionSvg(
      layoutComposition(
        { title: "Fresh bread", cta: "Order" },
        loaded.kit,
        format,
      ),
    ),
  );
};

beforeAll(async () => {
  await prisma.project.deleteMany({ where: { userId: OWNER } });
  await prisma.user.deleteMany({ where: { id: OWNER } });
  await prisma.user.create({
    data: { id: OWNER, email: "bk-owner@example.test" },
  });
  await prisma.project.create({
    data: {
      id: PROJECT,
      userId: OWNER,
      name: "Kit",
      brandName: "Forno Azul",
      type: "Business",
      status: "ACTIVE",
    },
  });
});
afterAll(async () => {
  await prisma.project.deleteMany({ where: { userId: OWNER } });
  await prisma.user.deleteMany({ where: { id: OWNER } });
  await prisma.$disconnect();
});

describe("brand kit (fase 10)", () => {
  it("applies the current version to two formats and brings the previous one back on restore", async () => {
    await createProfileVersion(prisma, {
      projectId: PROJECT,
      snapshot: await profileWith("#1D4ED8", "Playfair Display"),
      source: "GENERATED",
      mock: true,
    });
    const v1 = await render();
    for (const svg of v1) {
      expect(svg).toContain('fill="#1D4ED8"');
      expect(svg).toContain("Playfair Display");
    }
    await createProfileVersion(prisma, {
      projectId: PROJECT,
      snapshot: await profileWith("#DC2626", "Space Grotesk"),
      source: "MANUAL_EDIT",
      actorUserId: OWNER,
      mock: false,
    });
    for (const svg of await render()) {
      expect(svg).toContain('fill="#DC2626"');
      expect(svg).toContain("Space Grotesk");
      expect(svg).not.toContain("#1D4ED8");
    }
    const versions = await prisma.brandProfileVersion.findMany({
      where: { brandProfile: { projectId: PROJECT } },
      orderBy: { versionNumber: "asc" },
    });
    const restored = await restoreProfileVersion({
      userId: OWNER,
      projectId: PROJECT,
      versionId: versions[0]!.id,
    });
    expect(restored.ok).toBe(true);
    expect(await render()).toEqual(v1);
    // Restoring adds a version; the edited one is kept.
    expect(
      await prisma.brandProfileVersion.count({
        where: { brandProfile: { projectId: PROJECT } },
      }),
    ).toBe(3);
  });

  it("previews an older version without changing the current one", async () => {
    const loaded = (await loadBrandKit(prisma, {
      userId: OWNER,
      projectId: PROJECT,
    }))!;
    const red = loaded.versions.find((v) => v.versionNumber === 2)!;
    const preview = (await loadBrandKit(prisma, {
      userId: OWNER,
      projectId: PROJECT,
      versionId: red.id,
    }))!;
    expect(preview.kit.primary).toBe("#DC2626");
    const still = (await loadBrandKit(prisma, {
      userId: OWNER,
      projectId: PROJECT,
    }))!;
    expect(still.kit.primary).toBe("#1D4ED8");
    expect(
      await loadBrandKit(prisma, {
        userId: "someone-else",
        projectId: PROJECT,
      }),
    ).toBeNull();
  });
});
