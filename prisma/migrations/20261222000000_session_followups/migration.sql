-- CreateTable
CREATE TABLE "SessionFollowUp" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SessionFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SessionFollowUp_sessionId_createdAt_idx" ON "SessionFollowUp"("sessionId", "createdAt");

-- AddForeignKey
ALTER TABLE "SessionFollowUp" ADD CONSTRAINT "SessionFollowUp_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "PortalSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionFollowUp" ADD CONSTRAINT "SessionFollowUp_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
