-- CreateEnum
CREATE TYPE "PuzzleComplexity" AS ENUM ('MATE_IN_1', 'MATE_IN_2', 'FREE_CAPTURE', 'SIMPLE_TACTIC', 'STANDARD_COMBINATION', 'ADVANCED_COMBINATION', 'DEEP_CALCULATION');

-- CreateEnum
CREATE TYPE "PuzzleAttemptStatus" AS ENUM ('IN_PROGRESS', 'SOLVED', 'FAILED');

-- CreateTable
CREATE TABLE "puzzles" (
    "id" TEXT NOT NULL,
    "fen" TEXT NOT NULL,
    "moves" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "ratingDeviation" INTEGER NOT NULL DEFAULT 0,
    "popularity" INTEGER NOT NULL DEFAULT 0,
    "nbPlays" INTEGER NOT NULL DEFAULT 0,
    "themes" TEXT[],
    "openingTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "autoComplexity" "PuzzleComplexity" NOT NULL,
    "complexityOverride" "PuzzleComplexity",
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "puzzles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "puzzle_attempts" (
    "id" TEXT NOT NULL,
    "studentProfileId" TEXT NOT NULL,
    "puzzleId" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "puzzleRating" INTEGER NOT NULL,
    "complexity" "PuzzleComplexity" NOT NULL,
    "status" "PuzzleAttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "movesPlayed" INTEGER NOT NULL DEFAULT 0,
    "wrongMove" TEXT,
    "points" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "puzzle_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "puzzle_scores" (
    "id" TEXT NOT NULL,
    "studentProfileId" TEXT NOT NULL,
    "puzzleId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "complexity" "PuzzleComplexity" NOT NULL,
    "basePoints" DECIMAL(10,4) NOT NULL,
    "multiplier" DECIMAL(10,4) NOT NULL,
    "points" DECIMAL(10,4) NOT NULL,
    "solvedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "puzzle_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "puzzle_daily_activity" (
    "id" TEXT NOT NULL,
    "studentProfileId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "correct" INTEGER NOT NULL DEFAULT 0,
    "incorrect" INTEGER NOT NULL DEFAULT 0,
    "points" DECIMAL(10,4) NOT NULL DEFAULT 0,

    CONSTRAINT "puzzle_daily_activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "puzzle_score_adjustments" (
    "id" TEXT NOT NULL,
    "studentProfileId" TEXT NOT NULL,
    "points" DECIMAL(10,4) NOT NULL,
    "reason" TEXT NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "puzzle_score_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "puzzle_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "systemEnabled" BOOLEAN NOT NULL DEFAULT true,
    "leaderboardEnabled" BOOLEAN NOT NULL DEFAULT true,
    "levels" JSONB NOT NULL,
    "multipliers" JSONB NOT NULL,
    "minAttemptsForAccuracyBadge" INTEGER NOT NULL DEFAULT 20,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "puzzle_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "puzzle_audit_logs" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "puzzle_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "puzzles_rating_idx" ON "puzzles"("rating");

-- CreateIndex
CREATE INDEX "puzzles_isActive_rating_idx" ON "puzzles"("isActive", "rating");

-- CreateIndex
CREATE INDEX "puzzle_attempts_studentProfileId_startedAt_idx" ON "puzzle_attempts"("studentProfileId", "startedAt");

-- CreateIndex
CREATE INDEX "puzzle_attempts_studentProfileId_status_idx" ON "puzzle_attempts"("studentProfileId", "status");

-- CreateIndex
CREATE INDEX "puzzle_attempts_finishedAt_idx" ON "puzzle_attempts"("finishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "puzzle_scores_attemptId_key" ON "puzzle_scores"("attemptId");

-- CreateIndex
CREATE INDEX "puzzle_scores_solvedAt_idx" ON "puzzle_scores"("solvedAt");

-- CreateIndex
CREATE UNIQUE INDEX "puzzle_scores_studentProfileId_puzzleId_key" ON "puzzle_scores"("studentProfileId", "puzzleId");

-- CreateIndex
CREATE INDEX "puzzle_daily_activity_day_idx" ON "puzzle_daily_activity"("day");

-- CreateIndex
CREATE UNIQUE INDEX "puzzle_daily_activity_studentProfileId_day_key" ON "puzzle_daily_activity"("studentProfileId", "day");

-- CreateIndex
CREATE INDEX "puzzle_score_adjustments_studentProfileId_idx" ON "puzzle_score_adjustments"("studentProfileId");

-- CreateIndex
CREATE INDEX "puzzle_score_adjustments_createdAt_idx" ON "puzzle_score_adjustments"("createdAt");

-- CreateIndex
CREATE INDEX "puzzle_audit_logs_createdAt_idx" ON "puzzle_audit_logs"("createdAt");

-- AddForeignKey
ALTER TABLE "puzzle_attempts" ADD CONSTRAINT "puzzle_attempts_studentProfileId_fkey" FOREIGN KEY ("studentProfileId") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puzzle_attempts" ADD CONSTRAINT "puzzle_attempts_puzzleId_fkey" FOREIGN KEY ("puzzleId") REFERENCES "puzzles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puzzle_scores" ADD CONSTRAINT "puzzle_scores_studentProfileId_fkey" FOREIGN KEY ("studentProfileId") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puzzle_scores" ADD CONSTRAINT "puzzle_scores_puzzleId_fkey" FOREIGN KEY ("puzzleId") REFERENCES "puzzles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puzzle_daily_activity" ADD CONSTRAINT "puzzle_daily_activity_studentProfileId_fkey" FOREIGN KEY ("studentProfileId") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puzzle_score_adjustments" ADD CONSTRAINT "puzzle_score_adjustments_studentProfileId_fkey" FOREIGN KEY ("studentProfileId") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

