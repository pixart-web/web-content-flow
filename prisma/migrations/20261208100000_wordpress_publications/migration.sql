-- CreateTable
CREATE TABLE "WordPressPublication" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "contentItemId" TEXT NOT NULL,
    "siteUrl" TEXT NOT NULL,
    "postType" TEXT NOT NULL,
    "remotePostId" INTEGER NOT NULL,
    "remoteStatus" TEXT NOT NULL,
    "link" TEXT,
    "versionId" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WordPressPublication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WordPressPublication_projectId_updatedAt_idx" ON "WordPressPublication"("projectId", "updatedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "WordPressPublication_contentItemId_siteUrl_postType_key" ON "WordPressPublication"("contentItemId", "siteUrl", "postType");

-- AddForeignKey
ALTER TABLE "WordPressPublication" ADD CONSTRAINT "WordPressPublication_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

