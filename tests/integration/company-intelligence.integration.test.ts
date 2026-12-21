import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";

vi.mock("server-only", () => ({}));

import { buildCompanyProfile } from "../../src/server/company-intelligence/company-profile-service";
import { addKnowledgeDocument } from "../../src/server/knowledge/knowledge-service";

// Fase 06 (doc 61): extract the profile of two companies and associate
// every fact with the right source.

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

const OWNER = "ci-owner";
const companies = {
  bakery: {
    projectId: "ci-bakery",
    documents: [
      {
        title: "About Forno Azul",
        content:
          "Forno Azul is a family bakery based in Porto since 1962. We bake sourdough bread and pastéis de nata every morning. Our customers are neighbours, cafés and small hotels.",
      },
      {
        title: "Forno Azul FAQ",
        content:
          "We believe good bread needs time, so every loaf ferments for 24 hours. Orders: encomendas@fornoazul.example or +351 220 000 111.",
      },
    ],
  },
  studio: {
    projectId: "ci-studio",
    documents: [
      {
        title: "Kinetic Studio overview",
        content:
          "Kinetic Studio designs mobile apps for health clinics. Unlike generic agencies, we only work with certified medical teams. We have delivered 40 apps in 6 years.",
      },
    ],
  },
} as const;

beforeAll(async () => {
  await prisma.project.deleteMany({ where: { userId: OWNER } });
  await prisma.user.deleteMany({ where: { id: OWNER } });
  await prisma.user.create({
    data: { id: OWNER, email: "ci-owner@example.test" },
  });
  for (const company of Object.values(companies)) {
    await prisma.project.create({
      data: {
        id: company.projectId,
        userId: OWNER,
        name: company.projectId,
        brandName: company.projectId,
        type: "Business",
        status: "ACTIVE",
      },
    });
    for (const document of company.documents)
      await addKnowledgeDocument(prisma, company.projectId, {
        ...document,
        mediaType: "text/plain",
      });
  }
});
afterAll(async () => {
  await prisma.project.deleteMany({ where: { userId: OWNER } });
  await prisma.user.deleteMany({ where: { id: OWNER } });
  await prisma.$disconnect();
});

async function profileOf(
  company: keyof typeof companies,
  candidates?: Parameters<typeof buildCompanyProfile>[1]["candidates"],
) {
  const profile = await buildCompanyProfile(prisma, {
    userId: OWNER,
    projectId: companies[company].projectId,
    ...(candidates ? { candidates } : {}),
  });
  if (!profile) throw new Error("profile missing");
  return profile;
}

async function chunkText(chunkId: string) {
  return (
    await prisma.knowledgeChunk.findUniqueOrThrow({ where: { id: chunkId } })
  ).text;
}

describe("company intelligence (fase 06)", () => {
  it("builds each company's profile only from its own documents", async () => {
    const bakery = await profileOf("bakery");
    const studio = await profileOf("studio");
    expect(bakery.documents).toBe(2);
    expect(studio.documents).toBe(1);

    const bakeryDocs = await prisma.knowledgeDocument.findMany({
      where: { projectId: companies.bakery.projectId },
    });
    const ids = new Set(bakeryDocs.map((document) => document.id));
    expect(bakery.facts.length).toBeGreaterThanOrEqual(4);
    for (const fact of bakery.facts)
      expect(ids.has(fact.source.documentId)).toBe(true);
    expect(
      studio.facts.some((fact) => /bakery|bread|Forno/i.test(fact.statement)),
    ).toBe(false);
  });

  it("points every fact at the passage that holds its quote", async () => {
    for (const company of ["bakery", "studio"] as const) {
      const profile = await profileOf(company);
      for (const fact of profile.facts) {
        const text = await chunkText(fact.source.chunkId);
        expect(text.slice(fact.source.start, fact.source.end)).toBe(
          fact.source.quote,
        );
      }
    }
    const bakery = await profileOf("bakery");
    const email = bakery.facts.find((fact) => fact.category === "contact");
    expect(email?.source.documentTitle).toBe("Forno Azul FAQ");
    const location = bakery.facts.find((fact) =>
      fact.statement.includes("based in Porto"),
    );
    expect(location?.source.documentTitle).toBe("About Forno Azul");
    const studio = await profileOf("studio");
    expect(studio.facts.map((fact) => fact.category)).toEqual(
      expect.arrayContaining(["offering", "differentiator", "proof"]),
    );
  });

  it("moves a fact that cites the wrong passage and drops invented or foreign ones", async () => {
    const bakery = await profileOf("bakery");
    const about = bakery.facts.find(
      (fact) => fact.source.documentTitle === "About Forno Azul",
    )!;
    const faq = bakery.facts.find(
      (fact) => fact.source.documentTitle === "Forno Azul FAQ",
    )!;
    const studio = await profileOf("studio");
    const studioChunk = studio.facts[0]!.source.chunkId;

    const result = await profileOf("bakery", [
      // Right quote, wrong passage: moved to the FAQ.
      {
        category: "values",
        statement: "Every loaf ferments for a full day.",
        quote: "every loaf ferments for 24 hours",
        chunkId: about.source.chunkId,
      },
      // Invented: no passage says this.
      {
        category: "proof",
        statement: "Forno Azul won a national award.",
        quote: "won the national bread award",
        chunkId: faq.source.chunkId,
      },
      // Another company's passage: not part of this profile.
      {
        category: "offering",
        statement: "Designs apps for clinics.",
        quote: "designs mobile apps for health clinics",
        chunkId: studioChunk,
      },
    ]);
    const moved = result.facts.find(
      (fact) => fact.statement === "Every loaf ferments for a full day.",
    );
    expect(moved?.source.documentTitle).toBe("Forno Azul FAQ");
    expect(result.rejected.map((entry) => entry.candidate.statement)).toEqual([
      "Forno Azul won a national award.",
      "Designs apps for clinics.",
    ]);
    expect(
      result.facts.some((fact) => fact.source.chunkId === studioChunk),
    ).toBe(false);
  });

  it("refuses a project of another account", async () => {
    await expect(
      buildCompanyProfile(prisma, {
        userId: "someone-else",
        projectId: companies.bakery.projectId,
      }),
    ).resolves.toBeNull();
  });
});
