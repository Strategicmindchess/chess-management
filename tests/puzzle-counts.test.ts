import { beforeEach, describe, expect, it, vi } from "vitest";

const { solved, wrong } = vi.hoisted(() => ({ solved: vi.fn(), wrong: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { puzzleScore: { groupBy: solved }, puzzleAttempt: { groupBy: wrong } } }));

import { puzzleTotals } from "@/lib/puzzle-counts";
import { smcPuzzleCounts } from "@/lib/puzzles/leaderboard-counts";

describe("Puzzles that count for the leaderboard", () => {
  it("adds SMC website puzzles to the Lichess ones", () => {
    const t = puzzleTotals({ puzzleSolved: 30, puzzleAttempts: 40, smcPuzzleSolved: 120, smcPuzzleAttempts: 160 });
    expect(t).toEqual({ lichess: 30, smc: 120, solved: 150, attempts: 200, accuracy: 0.75 });
  });

  it("works for a student with only one of the two, or nothing at all", () => {
    expect(puzzleTotals({ puzzleSolved: 0, puzzleAttempts: 0, smcPuzzleSolved: 7, smcPuzzleAttempts: 10 }).accuracy).toBe(0.7);
    expect(puzzleTotals(null)).toEqual({ lichess: 0, smc: 0, solved: 0, attempts: 0, accuracy: 0 });
  });

  describe("on the SMC website", () => {
    beforeEach(() => {
      solved.mockResolvedValue([{ studentProfileId: "a", _count: { _all: 5 } }]);
      wrong.mockResolvedValue([
        { studentProfileId: "a", _count: { _all: 3 } },
        { studentProfileId: "b", _count: { _all: 2 } },
      ]);
    });

    it("counts first solves, and tries as solves plus wrong answers", async () => {
      const m = await smcPuzzleCounts(["a", "b", "c"], new Date("2026-12-01"), new Date("2026-12-31"));
      expect(m.get("a")).toEqual({ solved: 5, attempts: 8 });
      expect(m.get("b")).toEqual({ solved: 0, attempts: 2 });
      expect(m.has("c")).toBe(false);
      expect(solved.mock.calls[0][0].where.solvedAt).toEqual({ gte: new Date("2026-12-01"), lte: new Date("2026-12-31") });
    });
  });
});
