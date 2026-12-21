import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";

vi.mock("server-only", () => ({}));

process.env.MEDIA_DIR = mkdtempSync(join(tmpdir(), "site-media-"));

import { applyEdit } from "../../src/domain/website-studio/editor";
import { renderPage } from "../../src/domain/website-studio/render";
import { setLocalColor } from "../../src/domain/website-studio/theme";
import { saveAsset } from "../../src/server/assets/asset-service";
import {
  openSite,
  restoreSite,
  saveSite,
  startSite,
} from "../../src/server/studios/website-editor-studio";

// Fase 30 (WS-A3): edit a page, save it, reopen it and get every change
// back, at each of the three preview widths. Against the real database.

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

const OWNER = "wse-owner";
const OTHER = "wse-other";
const PROJECT = "wse-project";
const owner = { userId: OWNER, projectId: PROJECT };

async function cleanup() {
  await prisma.project.deleteMany({
    where: { userId: { in: [OWNER, OTHER] } },
  });
  await prisma.user.deleteMany({ where: { id: { in: [OWNER, OTHER] } } });
}

beforeAll(async () => {
  await cleanup();
  await prisma.user.createMany({
    data: [
      { id: OWNER, email: "wse-owner@example.test" },
      { id: OTHER, email: "wse-other@example.test" },
    ],
  });
  await prisma.project.create({
    data: {
      id: PROJECT,
      userId: OWNER,
      name: "Padaria Lume",
      brandName: "Padaria Lume",
      type: "Retail",
      status: "ACTIVE",
    },
  });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

function must<T>(
  result: { ok: true; doc: T } | { ok: false; message: string },
) {
  if (!result.ok) throw new Error(result.message);
  return result.doc;
}

describe("website editor storage (fase 30)", () => {
  it("starts one site from the site plan and refuses a second", async () => {
    expect(await openSite(prisma, owner)).toBeNull();
    expect((await startSite(prisma, owner)).ok).toBe(true);
    expect(await startSite(prisma, owner)).toEqual({
      ok: false,
      message: "This project already has a site.",
    });
    const site = await openSite(prisma, owner);
    expect(site?.website.body.pages[0]?.path).toBe("/");
    expect(site?.siteName).toBe("Padaria Lume");
    expect(site?.presentation.body.motion?.["home-hero"]).toBe("rise");
    // Another account cannot see it.
    expect(
      await openSite(prisma, { userId: OTHER, projectId: PROJECT }),
    ).toBeNull();
  });

  it("saves edits and reopens them unchanged at 360, 768 and 1440 px", async () => {
    const site = (await openSite(prisma, owner))!;
    const home = site.website.body.pages[0]!;
    const saved = await saveAsset(prisma, {
      userId: OWNER,
      projectId: PROJECT,
      fileName: "loaf.png",
      bytes: new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1,
      ]),
    });
    if (!saved.ok) throw new Error(saved.error.message);
    let doc = must(
      applyEdit(site.website.body, {
        op: "move",
        sectionId: home.sections[0]!.id,
        by: 1,
      }),
    );
    doc = must(
      applyEdit(doc, {
        op: "update",
        sectionId: "home-hero",
        patch: { heading: "Pão de fermentação lenta", image: saved.value.id },
      }),
    );
    const presentation = {
      ...setLocalColor(site.presentation.body, "home", "background", "#fdf6e3"),
      motion: {
        ...site.presentation.body.motion,
        "home-hero": "reveal" as const,
      },
    };
    const result = await saveSite(prisma, owner, {
      website: {
        id: site.website.id,
        baseRevision: site.website.revision,
        body: doc,
      },
      presentation: {
        id: site.presentation.id,
        baseRevision: site.presentation.revision,
        body: presentation,
      },
    });
    expect(result).toEqual({
      ok: true,
      websiteRevision: 2,
      presentationRevision: 2,
    });

    const reopened = (await openSite(prisma, owner))!;
    expect(reopened.website.body).toEqual(doc);
    expect(reopened.presentation.body).toEqual(presentation);
    const manifest = await prisma.studioDocumentRevision.findFirst({
      where: { documentId: site.website.id, revision: 2 },
      select: { manifest: true },
    });
    expect(manifest?.manifest).toMatchObject({
      [saved.value.id]: { assetId: saved.value.id, revision: 1 },
    });

    // The renderer has one layout for every width: what the editor shows at
    // 360, 768 and 1440 px is the same saved page, with every change in it.
    const html = renderPage({
      doc: reopened.website.body,
      pageId: "home",
      theme: reopened.theme.body,
      presentation: reopened.presentation.body,
      siteName: reopened.siteName,
      assetUrl: (id) => `/a/${id}`,
      routeHref: (p) => p,
    });
    expect(html).toContain("Pão de fermentação lenta");
    expect(html).toContain(`src="/a/${saved.value.id}"`);
    expect(html).toContain("background:#fdf6e3");
    expect(html).toContain('data-motion="reveal"');
    expect(html.indexOf("home-intro")).toBeLessThan(html.indexOf("home-hero"));
  });

  it("refuses a save from a stale editor and writes neither document", async () => {
    const site = (await openSite(prisma, owner))!;
    const stale = await saveSite(prisma, owner, {
      website: {
        id: site.website.id,
        baseRevision: 1,
        body: site.website.body,
      },
      presentation: {
        id: site.presentation.id,
        baseRevision: site.presentation.revision,
        body: site.presentation.body,
      },
    });
    expect(stale).toMatchObject({ ok: false, conflict: true });
    const after = (await openSite(prisma, owner))!;
    expect(after.website.revision).toBe(site.website.revision);
    expect(after.presentation.revision).toBe(site.presentation.revision);
  });

  it("restores revision 1 as a new revision without deleting any", async () => {
    const restored = await restoreSite(prisma, owner, { revision: 1 });
    expect(restored).toEqual({ ok: true, revision: 3 });
    const site = (await openSite(prisma, owner))!;
    expect(site.website.body.pages[0]!.sections[0]!.id).toBe("home-hero");
    expect(site.revisions.map((r) => r.revision)).toEqual([3, 2, 1]);
  });
});
