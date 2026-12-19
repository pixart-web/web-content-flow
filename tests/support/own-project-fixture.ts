import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import { SocialPostSnapshotSchema } from "../../src/domain/social/social-schemas";

// A project that belongs to one test file only. Worker suites used to borrow
// the project another suite had generated, so they failed when run alone or
// in a different order. Each suite now creates its own and removes it.

export type OwnProject = {
  userId: string;
  projectId: string;
  copyItemId: string;
  socialItemId: string;
  remove(): Promise<void>;
};

export async function createOwnProject(
  prisma: PrismaClient,
  prefix: string,
): Promise<OwnProject> {
  const userId = `${prefix}-owner`;
  const projectId = `${prefix}-project`;
  const remove = async () => {
    await prisma.project.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  };
  await remove();

  await prisma.user.create({
    data: { id: userId, email: `${prefix}-owner@example.test` },
  });
  await prisma.project.create({
    data: {
      id: projectId,
      userId,
      name: "UrbanStride",
      brandName: "UrbanStride",
      type: "Retail",
      status: "ACTIVE",
    },
  });
  const brandProfile = await prisma.brandProfile.create({
    data: { projectId },
  });
  const brandVersion = await prisma.brandProfileVersion.create({
    data: {
      brandProfileId: brandProfile.id,
      versionNumber: 1,
      schemaVersion: "1",
      snapshot: {},
      source: "MANUAL_EDIT",
      provenance: {},
    },
  });
  await prisma.project.update({
    where: { id: projectId },
    data: { currentBrandProfileVersionId: brandVersion.id },
  });

  async function item(
    module: "COPY" | "SOCIAL",
    type: string,
    title: string,
    snapshot: Prisma.InputJsonValue,
  ) {
    const created = await prisma.contentItem.create({
      data: {
        projectId,
        module,
        type,
        title,
        sourceBrandProfileVersionId: brandVersion.id,
      },
    });
    const version = await prisma.contentItemVersion.create({
      data: {
        contentItemId: created.id,
        versionNumber: 1,
        schemaVersion: "1.0",
        snapshot,
        source: "MANUAL_EDIT",
        brandProfileVersionId: brandVersion.id,
        provenance: {},
      },
    });
    await prisma.contentItem.update({
      where: { id: created.id },
      data: { currentVersionId: version.id },
    });
    return created.id;
  }

  // Same shape as the seed's LinkedIn post; parsed here so a schema change
  // fails this fixture loudly instead of the publishing test obscurely.
  const socialSnapshot = SocialPostSnapshotSchema.parse({
    schemaVersion: "1.0",
    contentType: "SOCIAL_POST",
    platform: "LINKEDIN",
    objective: "EDUCATION",
    title: "LinkedIn product design post",
    hook: "Why daily movement deserves considered footwear",
    body: "UrbanStride focuses on practical comfort for urban professionals.",
    callToAction: "Learn more",
    hashtags: ["UrbanDesign", "DailyMovement"],
    campaignName: "UrbanStride City Launch",
    provenance: {
      provider: "mock",
      model: "mock-social-v1",
      promptVersion: "social-content-1.0",
      schemaVersion: "1.0",
      requestId: `${prefix}-social-request`,
      generationJobId: null,
      brandProfileVersionId: brandVersion.id,
      generatedAt: "2026-01-01T00:00:00.000Z",
      mock: true,
    },
  });

  const copyItemId = await item(
    "COPY",
    "MARKETING_EMAIL",
    "Spring collection email",
    { subject: "The spring collection is here" },
  );
  const socialItemId = await item(
    "SOCIAL",
    "SOCIAL_POST",
    socialSnapshot.title,
    socialSnapshot,
  );

  return { userId, projectId, copyItemId, socialItemId, remove };
}
