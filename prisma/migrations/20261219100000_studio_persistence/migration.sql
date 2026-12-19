-- CreateEnum
CREATE TYPE "StudioDocumentKind" AS ENUM ('CINEMA', 'CINEMA_TIMELINE', 'WEBSITE', 'WEBSITE_THEME', 'WEBSITE_PRESENTATION');

-- CreateTable
CREATE TABLE "AssetRevision" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "storagePath" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "actorUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioDocument" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" "StudioDocumentKind" NOT NULL,
    "title" TEXT NOT NULL,
    "currentRevision" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioDocumentRevision" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "body" JSONB NOT NULL,
    "manifest" JSONB NOT NULL,
    "actorUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudioDocumentRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssetRevision_sha256_idx" ON "AssetRevision"("sha256");

-- CreateIndex
CREATE UNIQUE INDEX "AssetRevision_assetId_revision_key" ON "AssetRevision"("assetId", "revision");

-- CreateIndex
CREATE INDEX "StudioDocument_projectId_kind_updatedAt_idx" ON "StudioDocument"("projectId", "kind", "updatedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "StudioDocumentRevision_documentId_revision_key" ON "StudioDocumentRevision"("documentId", "revision");

-- AddForeignKey
ALTER TABLE "AssetRevision" ADD CONSTRAINT "AssetRevision_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioDocument" ADD CONSTRAINT "StudioDocument_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioDocumentRevision" ADD CONSTRAINT "StudioDocumentRevision_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "StudioDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Backfill (D-2): revision 1 of every existing asset, copied from its current
-- file. Reads "Asset" only; no existing row is changed or removed.
INSERT INTO "AssetRevision" ("id", "assetId", "revision", "sha256", "mimeType", "byteSize", "storagePath", "source", "createdAt")
SELECT 'rev1_' || "id", "id", 1, "sha256", "mimeType", "byteSize", "storagePath", 'UPLOAD', "createdAt"
FROM "Asset";
