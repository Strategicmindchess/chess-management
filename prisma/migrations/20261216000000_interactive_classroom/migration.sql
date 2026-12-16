-- CreateEnum
CREATE TYPE "ClassroomStatus" AS ENUM ('OPEN', 'ENDED');

-- CreateEnum
CREATE TYPE "LivePositionStatus" AS ENUM ('LIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "ClassTournamentStatus" AS ENUM ('RUNNING', 'FINISHED');

-- CreateEnum
CREATE TYPE "ClassGameStatus" AS ENUM ('CREATED', 'STARTED', 'FINISHED', 'ABORTED', 'ERROR', 'BYE');

-- CreateEnum
CREATE TYPE "ClassPuzzleMode" AS ENUM ('RACER', 'ROYALE');

-- CreateEnum
CREATE TYPE "ClassChallengeStatus" AS ENUM ('RUNNING', 'FINISHED');

-- CreateTable
CREATE TABLE "classroom_sessions" (
    "id" TEXT NOT NULL,
    "classInstanceId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "status" "ClassroomStatus" NOT NULL DEFAULT 'OPEN',
    "version" INTEGER NOT NULL DEFAULT 0,
    "pointsCorrect" INTEGER NOT NULL DEFAULT 10,
    "pointsFirstBonus" INTEGER NOT NULL DEFAULT 3,
    "pointsWrong" INTEGER NOT NULL DEFAULT 0,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "classroom_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "classroom_presence" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "studentProfileId" TEXT,
    "role" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "classroom_presence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_positions" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "fen" TEXT NOT NULL,
    "orientation" TEXT NOT NULL DEFAULT 'white',
    "answers" JSONB NOT NULL,
    "hint" TEXT,
    "hintShown" BOOLEAN NOT NULL DEFAULT false,
    "solutionShown" BOOLEAN NOT NULL DEFAULT false,
    "status" "LivePositionStatus" NOT NULL DEFAULT 'LIVE',
    "pointsCorrect" INTEGER NOT NULL,
    "pointsFirstBonus" INTEGER NOT NULL,
    "pointsWrong" INTEGER NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "createdByUserId" TEXT NOT NULL,

    CONSTRAINT "live_positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "live_answers" (
    "id" TEXT NOT NULL,
    "positionId" TEXT NOT NULL,
    "studentProfileId" TEXT NOT NULL,
    "moves" TEXT NOT NULL,
    "san" TEXT NOT NULL,
    "correct" BOOLEAN NOT NULL,
    "firstCorrect" BOOLEAN NOT NULL DEFAULT false,
    "points" INTEGER NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "live_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_tournaments" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "timeControl" TEXT NOT NULL,
    "rounds" INTEGER NOT NULL,
    "currentRound" INTEGER NOT NULL DEFAULT 0,
    "status" "ClassTournamentStatus" NOT NULL DEFAULT 'RUNNING',
    "coachPlays" BOOLEAN NOT NULL DEFAULT false,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "class_tournaments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_tournament_players" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "studentProfileId" TEXT,
    "isCoach" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT NOT NULL,
    "lichessUsername" TEXT NOT NULL,
    "seed" INTEGER NOT NULL,

    CONSTRAINT "class_tournament_players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_tournament_games" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "board" INTEGER NOT NULL,
    "whiteId" TEXT NOT NULL,
    "blackId" TEXT,
    "status" "ClassGameStatus" NOT NULL,
    "lichessGameId" TEXT,
    "url" TEXT,
    "urlWhite" TEXT,
    "urlBlack" TEXT,
    "result" TEXT,
    "pgn" TEXT,
    "manual" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    "syncedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "class_tournament_games_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_puzzle_challenges" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "mode" "ClassPuzzleMode" NOT NULL,
    "theme" TEXT,
    "level" TEXT NOT NULL,
    "puzzleCount" INTEGER NOT NULL,
    "timeLimitSec" INTEGER NOT NULL,
    "rounds" INTEGER NOT NULL DEFAULT 1,
    "currentRound" INTEGER NOT NULL DEFAULT 1,
    "status" "ClassChallengeStatus" NOT NULL DEFAULT 'RUNNING',
    "puzzleIds" TEXT[],
    "participants" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "pairings" JSONB NOT NULL DEFAULT '[]',
    "roundStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "roundEndsAt" TIMESTAMP(3) NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "class_puzzle_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_puzzle_entries" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "studentProfileId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "index" INTEGER NOT NULL DEFAULT 0,
    "movesPlayed" INTEGER NOT NULL DEFAULT 0,
    "solved" INTEGER NOT NULL DEFAULT 0,
    "attempted" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "class_puzzle_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_stars" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "sessionId" TEXT,
    "studentProfileId" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "awardedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "class_stars_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_score_resets" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "byUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "class_score_resets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "classroom_audit" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "sessionId" TEXT,
    "actorUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "classroom_audit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "classroom_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "coachesCanAwardStars" BOOLEAN NOT NULL DEFAULT true,
    "coachesCanResetScores" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedByUserId" TEXT,

    CONSTRAINT "classroom_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "classroom_sessions_classInstanceId_key" ON "classroom_sessions"("classInstanceId");

-- CreateIndex
CREATE INDEX "classroom_sessions_batchId_openedAt_idx" ON "classroom_sessions"("batchId", "openedAt");

-- CreateIndex
CREATE UNIQUE INDEX "classroom_presence_sessionId_userId_key" ON "classroom_presence"("sessionId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "live_positions_sessionId_seq_key" ON "live_positions"("sessionId", "seq");

-- CreateIndex
CREATE INDEX "live_answers_studentProfileId_idx" ON "live_answers"("studentProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "live_answers_positionId_studentProfileId_key" ON "live_answers"("positionId", "studentProfileId");

-- CreateIndex
CREATE INDEX "class_tournaments_batchId_createdAt_idx" ON "class_tournaments"("batchId", "createdAt");

-- CreateIndex
CREATE INDEX "class_tournament_players_tournamentId_idx" ON "class_tournament_players"("tournamentId");

-- CreateIndex
CREATE INDEX "class_tournament_games_tournamentId_round_idx" ON "class_tournament_games"("tournamentId", "round");

-- CreateIndex
CREATE INDEX "class_puzzle_challenges_batchId_createdAt_idx" ON "class_puzzle_challenges"("batchId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "class_puzzle_entries_challengeId_studentProfileId_round_key" ON "class_puzzle_entries"("challengeId", "studentProfileId", "round");

-- CreateIndex
CREATE INDEX "class_stars_batchId_createdAt_idx" ON "class_stars"("batchId", "createdAt");

-- CreateIndex
CREATE INDEX "class_stars_studentProfileId_idx" ON "class_stars"("studentProfileId");

-- CreateIndex
CREATE INDEX "class_score_resets_batchId_createdAt_idx" ON "class_score_resets"("batchId", "createdAt");

-- CreateIndex
CREATE INDEX "classroom_audit_batchId_createdAt_idx" ON "classroom_audit"("batchId", "createdAt");

-- CreateIndex
CREATE INDEX "classroom_audit_createdAt_idx" ON "classroom_audit"("createdAt");

-- AddForeignKey
ALTER TABLE "classroom_presence" ADD CONSTRAINT "classroom_presence_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "classroom_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_positions" ADD CONSTRAINT "live_positions_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "classroom_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "live_answers" ADD CONSTRAINT "live_answers_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "live_positions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_tournaments" ADD CONSTRAINT "class_tournaments_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "classroom_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_tournament_players" ADD CONSTRAINT "class_tournament_players_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "class_tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_tournament_games" ADD CONSTRAINT "class_tournament_games_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "class_tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_puzzle_challenges" ADD CONSTRAINT "class_puzzle_challenges_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "classroom_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_puzzle_entries" ADD CONSTRAINT "class_puzzle_entries_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "class_puzzle_challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
