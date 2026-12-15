-- AlterEnum
ALTER TYPE "MerchantReviewDecision" ADD VALUE 'APPROVE_EDIT';
ALTER TYPE "MerchantReviewDecision" ADD VALUE 'REJECT_EDIT';

-- AlterTable
ALTER TABLE "UserProfile"
ADD COLUMN "governorateId" UUID,
ADD COLUMN "districtId" UUID;

-- CreateIndex
CREATE INDEX "UserProfile_governorateId_districtId_idx" ON "UserProfile"("governorateId", "districtId");

-- AddForeignKey
ALTER TABLE "UserProfile"
ADD CONSTRAINT "UserProfile_governorateId_fkey"
FOREIGN KEY ("governorateId") REFERENCES "Governorate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserProfile"
ADD CONSTRAINT "UserProfile_districtId_governorateId_fkey"
FOREIGN KEY ("districtId", "governorateId") REFERENCES "District"("id", "governorateId") ON DELETE RESTRICT ON UPDATE CASCADE;
