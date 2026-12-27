-- 1. Separate SMC ratings for Rapid and Blitz.
--    "rating" and "games" become the Rapid ones; Blitz gets its own columns.
-- 2. Puzzles solved on the SMC website count for the student leaderboard,
--    next to the Lichess ones.
-- Run it while no tournament is being played.

ALTER TABLE "swiss_ratings"
  ADD COLUMN IF NOT EXISTS "blitzRating" INTEGER NOT NULL DEFAULT 1500,
  ADD COLUMN IF NOT EXISTS "blitzGames" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "ChessActivitySnapshot"
  ADD COLUMN IF NOT EXISTS "smcPuzzleAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "smcPuzzleSolved" INTEGER NOT NULL DEFAULT 0;

-- Both ratings are worked out again from every rated game played so far, in
-- the order they were finished, with the same rule as the website: everyone
-- starts at 1500, K = 40 for the first 30 games (of that kind), then 20.
-- It starts from the games each time, so running it twice gives the same result.
DO $$
DECLARE
  g RECORD;
  wr INTEGER; wn INTEGER; br INTEGER; bn INTEGER;
  dw INTEGER; db INTEGER;
  s DOUBLE PRECISION;
BEGIN
  UPDATE "swiss_ratings" SET "rating" = 1500, "games" = 0, "blitzRating" = 1500, "blitzGames" = 0;
  FOR g IN
    SELECT t."kind", x."result", w."userId" AS uw, b."userId" AS ub
    FROM "swiss_games" x
    JOIN "swiss_tournaments" t ON t."id" = x."tournamentId"
    JOIN "swiss_players" w ON w."id" = x."whiteId"
    JOIN "swiss_players" b ON b."id" = x."blackId"
    WHERE x."status" = 'FINISHED'
      AND x."result" IN ('1-0', '0-1', '1/2-1/2')
      AND COALESCE(x."endReason", '') NOT IN ('noshow', 'admin')
      AND w."userId" <> b."userId"
    ORDER BY x."finishedAt", x."id"
  LOOP
    SELECT CASE WHEN g."kind" = 'BLITZ' THEN "blitzRating" ELSE "rating" END,
           CASE WHEN g."kind" = 'BLITZ' THEN "blitzGames" ELSE "games" END
      INTO wr, wn FROM "swiss_ratings" WHERE "userId" = g.uw;
    CONTINUE WHEN NOT FOUND;
    SELECT CASE WHEN g."kind" = 'BLITZ' THEN "blitzRating" ELSE "rating" END,
           CASE WHEN g."kind" = 'BLITZ' THEN "blitzGames" ELSE "games" END
      INTO br, bn FROM "swiss_ratings" WHERE "userId" = g.ub;
    CONTINUE WHEN NOT FOUND;

    s := CASE g."result" WHEN '1-0' THEN 1 WHEN '0-1' THEN 0 ELSE 0.5 END;
    dw := floor((CASE WHEN wn < 30 THEN 40 ELSE 20 END) * (s - 1 / (1 + power(10::float8, (br - wr) / 400.0::float8))) + 0.5);
    db := floor((CASE WHEN bn < 30 THEN 40 ELSE 20 END) * ((1 - s) - 1 / (1 + power(10::float8, (wr - br) / 400.0::float8))) + 0.5);

    IF g."kind" = 'BLITZ' THEN
      UPDATE "swiss_ratings" SET "blitzRating" = GREATEST(100, "blitzRating" + dw), "blitzGames" = "blitzGames" + 1 WHERE "userId" = g.uw;
      UPDATE "swiss_ratings" SET "blitzRating" = GREATEST(100, "blitzRating" + db), "blitzGames" = "blitzGames" + 1 WHERE "userId" = g.ub;
    ELSE
      UPDATE "swiss_ratings" SET "rating" = GREATEST(100, "rating" + dw), "games" = "games" + 1 WHERE "userId" = g.uw;
      UPDATE "swiss_ratings" SET "rating" = GREATEST(100, "rating" + db), "games" = "games" + 1 WHERE "userId" = g.ub;
    END IF;
  END LOOP;
END $$;
