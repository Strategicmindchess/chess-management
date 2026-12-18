-- CreateEnum
CREATE TYPE "SessionKind" AS ENUM ('DEMO', 'COVER_UP', 'MASTERCLASS');

-- CreateEnum
CREATE TYPE "ConnectionState" AS ENUM ('HEAD_ASSIGNED', 'CONNECTED', 'HELD_NOT_CONNECTED', 'DEMO_NOT_HELD');

-- CreateEnum
CREATE TYPE "ConversionState" AS ENUM ('PENDING_DECISION', 'CONVERTED', 'NOT_CONVERTED');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'COORDINATOR';

-- CreateTable
CREATE TABLE "PortalSession" (
    "id" TEXT NOT NULL,
    "kind" "SessionKind" NOT NULL,
    "title" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "lead" TEXT,
    "leadContact" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "duration" INTEGER NOT NULL,
    "meetingLink" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "fee" INTEGER NOT NULL DEFAULT 100,
    "completedAt" TIMESTAMP(3),
    "attendance" BOOLEAN,
    "feedback" TEXT,
    "feedbackSubmittedAt" TIMESTAMP(3),
    "connection" "ConnectionState",
    "headId" TEXT,
    "conversion" "ConversionState" NOT NULL DEFAULT 'PENDING_DECISION',
    "feedbackLocked" BOOLEAN NOT NULL DEFAULT false,
    "payoutAmount" INTEGER NOT NULL DEFAULT 0,
    "payoutStatus" TEXT NOT NULL DEFAULT 'Not payable',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PortalSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SessionParticipant" (
    "sessionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "present" BOOLEAN,

    CONSTRAINT "SessionParticipant_pkey" PRIMARY KEY ("sessionId","studentId")
);

-- CreateIndex
CREATE INDEX "PortalSession_kind_scheduledAt_idx" ON "PortalSession"("kind", "scheduledAt");

-- CreateIndex
CREATE INDEX "PortalSession_coachId_kind_scheduledAt_idx" ON "PortalSession"("coachId", "kind", "scheduledAt");

-- CreateIndex
CREATE INDEX "SessionParticipant_studentId_sessionId_idx" ON "SessionParticipant"("studentId", "sessionId");

-- AddForeignKey
ALTER TABLE "PortalSession" ADD CONSTRAINT "PortalSession_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "coach_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortalSession" ADD CONSTRAINT "PortalSession_headId_fkey" FOREIGN KEY ("headId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionParticipant" ADD CONSTRAINT "SessionParticipant_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "PortalSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionParticipant" ADD CONSTRAINT "SessionParticipant_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
