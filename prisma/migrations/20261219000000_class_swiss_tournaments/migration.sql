-- AlterTable
ALTER TABLE "swiss_ratings" ADD COLUMN     "username" TEXT;

-- AlterTable
ALTER TABLE "swiss_tournaments" ADD COLUMN     "classSessionId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "swiss_ratings_username_key" ON "swiss_ratings"("username");

-- CreateIndex
CREATE INDEX "swiss_tournaments_classSessionId_idx" ON "swiss_tournaments"("classSessionId");

-- AddForeignKey
ALTER TABLE "swiss_tournaments" ADD CONSTRAINT "swiss_tournaments_classSessionId_fkey" FOREIGN KEY ("classSessionId") REFERENCES "classroom_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

