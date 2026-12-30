-- 1. Chocolate Points won in SMC tournaments: 1 point for finishing 1st or
--    for being the Best SMC player (highest enrolled, non-Advanced student).
-- 2. The student's daily puzzle streak on the SMC website, kept with the
--    leaderboard numbers of each week and month.
-- Only adds things; nothing existing is changed.

CREATE TABLE IF NOT EXISTS "chocolate_tournament_points" (
  "id" TEXT NOT NULL,
  "studentProfileId" TEXT NOT NULL,
  "swissTournamentId" TEXT NOT NULL,
  "month" TEXT NOT NULL,
  "points" INTEGER NOT NULL DEFAULT 1,
  "firstPlace" BOOLEAN NOT NULL DEFAULT false,
  "bestSmc" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chocolate_tournament_points_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chocolate_tournament_points_studentProfileId_fkey" FOREIGN KEY ("studentProfileId") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "chocolate_tournament_points_swissTournamentId_fkey" FOREIGN KEY ("swissTournamentId") REFERENCES "swiss_tournaments"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "chocolate_tournament_points_swissTournamentId_studentProfil_key" ON "chocolate_tournament_points"("swissTournamentId", "studentProfileId");
CREATE INDEX IF NOT EXISTS "chocolate_tournament_points_studentProfileId_month_idx" ON "chocolate_tournament_points"("studentProfileId", "month");

ALTER TABLE "ChessActivitySnapshot"
  ADD COLUMN IF NOT EXISTS "smcStreakDays" INTEGER NOT NULL DEFAULT 0;
