-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "demo_expires_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "organizations_demo_expires_at_idx" ON "organizations"("demo_expires_at");
