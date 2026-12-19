-- AlterTable
ALTER TABLE "VideoRender" ADD COLUMN     "idempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "VideoRender_projectId_idempotencyKey_key" ON "VideoRender"("projectId", "idempotencyKey");

