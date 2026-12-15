-- DropIndex
DROP INDEX "UserSession_tokenHash_key";

-- AlterTable
ALTER TABLE "UserSession" DROP COLUMN "tokenHash";

-- AlterTable
ALTER TABLE "UserProfile" ADD COLUMN "avatarAssetId" UUID;

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "consumedAt" TIMESTAMPTZ(6),
    "replacedById" UUID,
    "replacedBySessionId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_sessionId_expiresAt_idx" ON "RefreshToken"("sessionId", "expiresAt");

-- CreateIndex
CREATE INDEX "RefreshToken_sessionId_createdAt_idx" ON "RefreshToken"("sessionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_id_sessionId_key" ON "RefreshToken"("id", "sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_replacedById_replacedBySessionId_key" ON "RefreshToken"("replacedById", "replacedBySessionId");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_one_unconsumed_per_session_key" ON "RefreshToken"("sessionId") WHERE ("consumedAt" IS NULL);

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_avatarAssetId_fkey" FOREIGN KEY ("avatarAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "UserSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_replacedById_replacedBySessionId_fkey" FOREIGN KEY ("replacedById", "replacedBySessionId") REFERENCES "RefreshToken"("id", "sessionId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enforce replacement token consistency
ALTER TABLE "RefreshToken"
ADD CONSTRAINT "RefreshToken_replacement_consistency_check"
CHECK (
    (
        "replacedById" IS NULL
        AND "replacedBySessionId" IS NULL
    )
    OR
    (
        "replacedById" IS NOT NULL
        AND "replacedBySessionId" IS NOT NULL
        AND "replacedBySessionId" = "sessionId"
        AND "replacedById" <> "id"
        AND "consumedAt" IS NOT NULL
    )
);
