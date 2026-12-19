-- CreateEnum
CREATE TYPE "OfferStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'STOPPED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "OfferRevisionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OfferReviewDecision" AS ENUM ('APPROVE', 'REJECT', 'REQUEST_CHANGES', 'APPROVE_EDIT', 'REJECT_EDIT', 'REQUEST_EDIT_CHANGES', 'ADMIN_STOP', 'ADMIN_REACTIVATE');

-- CreateEnum
CREATE TYPE "OfferCurrency" AS ENUM ('YER', 'YER_OLD', 'YER_NEW', 'SAR', 'USD');

-- CreateEnum
CREATE TYPE "OfferStopActor" AS ENUM ('MERCHANT', 'ADMIN');

-- CreateTable
CREATE TABLE "Offer" (
    "id" UUID NOT NULL,
    "merchantProfileId" UUID NOT NULL,
    "status" "OfferStatus" NOT NULL DEFAULT 'PENDING',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "originalPrice" DECIMAL(12,2) NOT NULL,
    "discountedPrice" DECIMAL(12,2) NOT NULL,
    "discountPercentage" DECIMAL(5,2) NOT NULL,
    "currency" "OfferCurrency" NOT NULL DEFAULT 'YER',
    "terms" TEXT,
    "businessCategoryId" UUID NOT NULL,
    "governorateId" UUID NOT NULL,
    "districtId" UUID NOT NULL,
    "detailedAddress" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(6) NOT NULL,
    "endsAt" TIMESTAMPTZ(6) NOT NULL,
    "publishedAt" TIMESTAMPTZ(6),
    "rejectionReason" TEXT,
    "changeRequestNotes" TEXT,
    "stoppedAt" TIMESTAMPTZ(6),
    "stoppedByRole" "OfferStopActor",
    "stoppedByUserId" UUID,
    "stopReason" TEXT,
    "expiredAt" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Offer_prices_check" CHECK ("originalPrice" > 0 AND "discountedPrice" > 0 AND "discountedPrice" < "originalPrice"),
    CONSTRAINT "Offer_dates_check" CHECK ("endsAt" > "startsAt")
);

-- CreateTable
CREATE TABLE "OfferImage" (
    "id" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "mediaAssetId" UUID NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfferImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfferRevision" (
    "id" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "versionNo" INTEGER NOT NULL,
    "status" "OfferRevisionStatus" NOT NULL DEFAULT 'PENDING',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "originalPrice" DECIMAL(12,2) NOT NULL,
    "discountedPrice" DECIMAL(12,2) NOT NULL,
    "discountPercentage" DECIMAL(5,2) NOT NULL,
    "currency" "OfferCurrency" NOT NULL DEFAULT 'YER',
    "terms" TEXT,
    "businessCategoryId" UUID NOT NULL,
    "governorateId" UUID NOT NULL,
    "districtId" UUID NOT NULL,
    "detailedAddress" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(6) NOT NULL,
    "endsAt" TIMESTAMPTZ(6) NOT NULL,
    "rejectionReason" TEXT,
    "changeRequestNotes" TEXT,
    "submittedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "OfferRevision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OfferRevision_prices_check" CHECK ("originalPrice" > 0 AND "discountedPrice" > 0 AND "discountedPrice" < "originalPrice"),
    CONSTRAINT "OfferRevision_dates_check" CHECK ("endsAt" > "startsAt")
);

-- CreateTable
CREATE TABLE "OfferRevisionImage" (
    "id" UUID NOT NULL,
    "revisionId" UUID NOT NULL,
    "mediaAssetId" UUID NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfferRevisionImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfferReview" (
    "id" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "revisionId" UUID,
    "reviewerUserId" UUID NOT NULL,
    "decision" "OfferReviewDecision" NOT NULL,
    "previousStatus" "OfferStatus" NOT NULL,
    "newStatus" "OfferStatus" NOT NULL,
    "reason" TEXT,
    "decidedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfferReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Offer_merchantProfileId_status_createdAt_idx" ON "Offer"("merchantProfileId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Offer_status_endsAt_idx" ON "Offer"("status", "endsAt");

-- CreateIndex
CREATE INDEX "Offer_status_createdAt_idx" ON "Offer"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Offer_businessCategoryId_idx" ON "Offer"("businessCategoryId");

-- CreateIndex
CREATE INDEX "Offer_governorateId_districtId_idx" ON "Offer"("governorateId", "districtId");

-- CreateIndex
CREATE UNIQUE INDEX "OfferImage_offerId_mediaAssetId_key" ON "OfferImage"("offerId", "mediaAssetId");

-- CreateIndex
CREATE INDEX "OfferImage_offerId_sortOrder_idx" ON "OfferImage"("offerId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "OfferRevision_id_offerId_key" ON "OfferRevision"("id", "offerId");

-- CreateIndex
CREATE UNIQUE INDEX "OfferRevision_offerId_versionNo_key" ON "OfferRevision"("offerId", "versionNo");

-- CreateIndex
CREATE INDEX "OfferRevision_offerId_status_createdAt_idx" ON "OfferRevision"("offerId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "OfferRevision_status_createdAt_idx" ON "OfferRevision"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OfferRevisionImage_revisionId_mediaAssetId_key" ON "OfferRevisionImage"("revisionId", "mediaAssetId");

-- CreateIndex
CREATE INDEX "OfferRevisionImage_revisionId_sortOrder_idx" ON "OfferRevisionImage"("revisionId", "sortOrder");

-- CreateIndex
CREATE INDEX "OfferReview_offerId_decidedAt_idx" ON "OfferReview"("offerId", "decidedAt");

-- CreateIndex
CREATE INDEX "OfferReview_reviewerUserId_decidedAt_idx" ON "OfferReview"("reviewerUserId", "decidedAt");

-- CreateIndex
CREATE INDEX "OfferReview_decision_decidedAt_idx" ON "OfferReview"("decision", "decidedAt");

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_merchantProfileId_fkey" FOREIGN KEY ("merchantProfileId") REFERENCES "MerchantProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_businessCategoryId_fkey" FOREIGN KEY ("businessCategoryId") REFERENCES "BusinessCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_governorateId_fkey" FOREIGN KEY ("governorateId") REFERENCES "Governorate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_districtId_governorateId_fkey" FOREIGN KEY ("districtId", "governorateId") REFERENCES "District"("id", "governorateId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_stoppedByUserId_fkey" FOREIGN KEY ("stoppedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferImage" ADD CONSTRAINT "OfferImage_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferImage" ADD CONSTRAINT "OfferImage_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferRevision" ADD CONSTRAINT "OfferRevision_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferRevision" ADD CONSTRAINT "OfferRevision_businessCategoryId_fkey" FOREIGN KEY ("businessCategoryId") REFERENCES "BusinessCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferRevision" ADD CONSTRAINT "OfferRevision_governorateId_fkey" FOREIGN KEY ("governorateId") REFERENCES "Governorate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferRevision" ADD CONSTRAINT "OfferRevision_districtId_governorateId_fkey" FOREIGN KEY ("districtId", "governorateId") REFERENCES "District"("id", "governorateId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferRevisionImage" ADD CONSTRAINT "OfferRevisionImage_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "OfferRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferRevisionImage" ADD CONSTRAINT "OfferRevisionImage_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferReview" ADD CONSTRAINT "OfferReview_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferReview" ADD CONSTRAINT "OfferReview_revisionId_offerId_fkey" FOREIGN KEY ("revisionId", "offerId") REFERENCES "OfferRevision"("id", "offerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferReview" ADD CONSTRAINT "OfferReview_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
