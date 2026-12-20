-- CreateTable
CREATE TABLE "swiss_chat_messages" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "swiss_chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "swiss_chat_messages_tournamentId_createdAt_idx" ON "swiss_chat_messages"("tournamentId", "createdAt");

-- AddForeignKey
ALTER TABLE "swiss_chat_messages" ADD CONSTRAINT "swiss_chat_messages_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "swiss_tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

