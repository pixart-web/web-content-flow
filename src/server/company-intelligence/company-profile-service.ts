import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  type CompanyFact,
  extractFactCandidates,
  type FactCandidate,
  groundFacts,
  type KnowledgePassage,
  type RejectedCandidate,
} from "@/domain/company-intelligence/company-profile";

// Fase 06: the company profile of one project, from that project's
// knowledge documents only. Runs locally and needs no AI model; candidates
// from a model can be passed in and go through the same grounding.

export type CompanyProfile = Readonly<{
  projectId: string;
  documents: number;
  facts: readonly CompanyFact[];
  rejected: readonly RejectedCandidate[];
}>;

const MAX_PASSAGES = 2_000;

export async function loadProjectPassages(
  prisma: PrismaClient,
  input: { userId: string; projectId: string },
): Promise<KnowledgePassage[] | null> {
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId: input.userId },
    select: { id: true },
  });
  if (!project) return null;
  const chunks = await prisma.knowledgeChunk.findMany({
    where: { projectId: project.id, document: { projectId: project.id } },
    orderBy: [{ document: { createdAt: "asc" } }, { ordinal: "asc" }],
    take: MAX_PASSAGES,
    select: {
      id: true,
      ordinal: true,
      text: true,
      documentId: true,
      document: { select: { title: true } },
    },
  });
  return chunks.map((chunk) => ({
    id: chunk.id,
    documentId: chunk.documentId,
    documentTitle: chunk.document.title,
    ordinal: chunk.ordinal,
    text: chunk.text,
  }));
}

export async function buildCompanyProfile(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    // Extra candidates, e.g. proposed by a local model. Never trusted:
    // each must quote a passage of this project.
    candidates?: readonly FactCandidate[];
  },
): Promise<CompanyProfile | null> {
  const passages = await loadProjectPassages(prisma, input);
  if (!passages) return null;
  const { facts, rejected } = groundFacts(
    [...extractFactCandidates(passages), ...(input.candidates ?? [])],
    passages,
  );
  return {
    projectId: input.projectId,
    documents: new Set(passages.map((passage) => passage.documentId)).size,
    facts,
    rejected,
  };
}
