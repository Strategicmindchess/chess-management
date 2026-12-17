-- AlterTable
ALTER TABLE "classroom_sessions" ADD COLUMN     "answerTimeSec" INTEGER NOT NULL DEFAULT 120,
ADD COLUMN     "chatEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "pointsHint" INTEGER NOT NULL DEFAULT 2;

-- AlterTable
ALTER TABLE "live_positions" ADD COLUMN     "endsAt" TIMESTAMP(3),
ADD COLUMN     "pointsHint" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "theme" TEXT,
ADD COLUMN     "timeLimitSec" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "live_answers" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "hintUsed" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "class_chat_messages" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "class_chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "class_chat_messages_sessionId_createdAt_idx" ON "class_chat_messages"("sessionId", "createdAt");

-- AddForeignKey
ALTER TABLE "class_chat_messages" ADD CONSTRAINT "class_chat_messages_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "classroom_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

