-- Puzzles open to coaches (rows keyed by user), SMC Swiss tournaments played
-- on the SMC board with their own SMC rating, and their points in the
-- student leaderboard. Additive only.

-- CreateEnum
CREATE TYPE "SwissStatus" AS ENUM ('SCHEDULED', 'RUNNING', 'FINISHED', 'CANCELLED');

-- AlterTable
ALTER TABLE "TournamentScore" ADD COLUMN     "swissTournamentId" TEXT,
ALTER COLUMN "coachId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "puzzle_attempts" ADD COLUMN "userId" TEXT;
-- Existing rows all belong to students: copy each student's user id across.
UPDATE "puzzle_attempts" x SET "userId" = sp."userId" FROM "student_profiles" sp WHERE sp."id" = x."studentProfileId";
ALTER TABLE "puzzle_attempts" ALTER COLUMN "userId" SET NOT NULL,
ALTER COLUMN "studentProfileId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "puzzle_scores" ADD COLUMN "userId" TEXT;
-- Existing rows all belong to students: copy each student's user id across.
UPDATE "puzzle_scores" x SET "userId" = sp."userId" FROM "student_profiles" sp WHERE sp."id" = x."studentProfileId";
ALTER TABLE "puzzle_scores" ALTER COLUMN "userId" SET NOT NULL,
ALTER COLUMN "studentProfileId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "puzzle_daily_activity" ADD COLUMN "userId" TEXT;
-- Existing rows all belong to students: copy each student's user id across.
UPDATE "puzzle_daily_activity" x SET "userId" = sp."userId" FROM "student_profiles" sp WHERE sp."id" = x."studentProfileId";
ALTER TABLE "puzzle_daily_activity" ALTER COLUMN "userId" SET NOT NULL,
ALTER COLUMN "studentProfileId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "puzzle_score_adjustments" ADD COLUMN "userId" TEXT;
-- Existing rows all belong to students: copy each student's user id across.
UPDATE "puzzle_score_adjustments" x SET "userId" = sp."userId" FROM "student_profiles" sp WHERE sp."id" = x."studentProfileId";
ALTER TABLE "puzzle_score_adjustments" ALTER COLUMN "userId" SET NOT NULL,
ALTER COLUMN "studentProfileId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "swiss_ratings" (
    "userId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL DEFAULT 1500,
    "games" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "swiss_ratings_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "swiss_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "slots" JSONB NOT NULL,
    "rapidPoints" INTEGER NOT NULL DEFAULT 15,
    "blitzPoints" INTEGER NOT NULL DEFAULT 10,
    "daysAhead" INTEGER NOT NULL DEFAULT 7,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "swiss_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "swiss_tournaments" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "timeControl" TEXT NOT NULL,
    "limitSec" INTEGER NOT NULL,
    "incrementSec" INTEGER NOT NULL,
    "rounds" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "status" "SwissStatus" NOT NULL DEFAULT 'SCHEDULED',
    "currentRound" INTEGER NOT NULL DEFAULT 0,
    "roundStartedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "maxPoints" INTEGER NOT NULL,
    "slotKey" TEXT,
    "pointsAwarded" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "swiss_tournaments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "swiss_players" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "studentProfileId" TEXT,
    "rating" INTEGER NOT NULL DEFAULT 1500,
    "seed" INTEGER NOT NULL DEFAULT 0,
    "joinedRound" INTEGER NOT NULL DEFAULT 0,
    "withdrawn" BOOLEAN NOT NULL DEFAULT false,
    "disqualified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "swiss_players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "swiss_games" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "board" INTEGER NOT NULL,
    "whiteId" TEXT NOT NULL,
    "blackId" TEXT,
    "result" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PLAYING',
    "endReason" TEXT,
    "moves" TEXT NOT NULL DEFAULT '',
    "fen" TEXT NOT NULL DEFAULT 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    "whiteMs" INTEGER NOT NULL DEFAULT 0,
    "blackMs" INTEGER NOT NULL DEFAULT 0,
    "turnStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "drawOffer" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "manual" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "swiss_games_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "swiss_tournaments_slotKey_key" ON "swiss_tournaments"("slotKey");

-- CreateIndex
CREATE INDEX "swiss_tournaments_status_startsAt_idx" ON "swiss_tournaments"("status", "startsAt");

-- CreateIndex
CREATE INDEX "swiss_players_tournamentId_idx" ON "swiss_players"("tournamentId");

-- CreateIndex
CREATE UNIQUE INDEX "swiss_players_tournamentId_userId_key" ON "swiss_players"("tournamentId", "userId");

-- CreateIndex
CREATE INDEX "swiss_games_tournamentId_round_idx" ON "swiss_games"("tournamentId", "round");

-- CreateIndex
CREATE INDEX "swiss_games_status_idx" ON "swiss_games"("status");

-- CreateIndex
CREATE UNIQUE INDEX "swiss_games_tournamentId_round_whiteId_key" ON "swiss_games"("tournamentId", "round", "whiteId");

-- CreateIndex
CREATE UNIQUE INDEX "TournamentScore_studentProfileId_swissTournamentId_periodTy_key" ON "TournamentScore"("studentProfileId", "swissTournamentId", "periodType");

-- CreateIndex
CREATE INDEX "puzzle_attempts_userId_startedAt_idx" ON "puzzle_attempts"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "puzzle_attempts_userId_status_idx" ON "puzzle_attempts"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "puzzle_scores_userId_puzzleId_key" ON "puzzle_scores"("userId", "puzzleId");

-- CreateIndex
CREATE UNIQUE INDEX "puzzle_daily_activity_userId_day_key" ON "puzzle_daily_activity"("userId", "day");

-- CreateIndex
CREATE INDEX "puzzle_score_adjustments_userId_idx" ON "puzzle_score_adjustments"("userId");

-- AddForeignKey
ALTER TABLE "TournamentScore" ADD CONSTRAINT "TournamentScore_swissTournamentId_fkey" FOREIGN KEY ("swissTournamentId") REFERENCES "swiss_tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puzzle_attempts" ADD CONSTRAINT "puzzle_attempts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puzzle_scores" ADD CONSTRAINT "puzzle_scores_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puzzle_daily_activity" ADD CONSTRAINT "puzzle_daily_activity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puzzle_score_adjustments" ADD CONSTRAINT "puzzle_score_adjustments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "swiss_ratings" ADD CONSTRAINT "swiss_ratings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "swiss_players" ADD CONSTRAINT "swiss_players_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "swiss_tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "swiss_players" ADD CONSTRAINT "swiss_players_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "swiss_games" ADD CONSTRAINT "swiss_games_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "swiss_tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

