-- SMC tournaments: fair-play bans, and the rating change of every game.
-- Only adds empty columns (existing rows and code are not affected).

ALTER TABLE "swiss_ratings"
  ADD COLUMN IF NOT EXISTS "bannedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "banReason" TEXT,
  ADD COLUMN IF NOT EXISTS "bannedByUserId" TEXT;

ALTER TABLE "swiss_players"
  ADD COLUMN IF NOT EXISTS "ratingAfter" INTEGER;

ALTER TABLE "swiss_games"
  ADD COLUMN IF NOT EXISTS "whiteRating" INTEGER,
  ADD COLUMN IF NOT EXISTS "blackRating" INTEGER,
  ADD COLUMN IF NOT EXISTS "whiteDiff" INTEGER,
  ADD COLUMN IF NOT EXISTS "blackDiff" INTEGER;

-- The latest finished tournament of each player: their rating now is their
-- rating after it, so its standings show the real ratings straight away.
UPDATE "swiss_players" p
SET "ratingAfter" = r."rating"
FROM "swiss_ratings" r, "swiss_tournaments" t
WHERE r."userId" = p."userId"
  AND r."games" > 0
  AND t."id" = p."tournamentId"
  AND t."status" = 'FINISHED'
  AND p."ratingAfter" IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "swiss_players" p2
    JOIN "swiss_tournaments" t2 ON t2."id" = p2."tournamentId"
    WHERE p2."userId" = p."userId" AND t2."status" IN ('FINISHED', 'RUNNING') AND t2."startsAt" > t."startsAt"
  );
