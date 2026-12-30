import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { shownPoints } from "@/lib/leaderboard-score";
import { streakLength, streakPoints, usesSmcStreak } from "@/lib/streak";
import { chocolateWinners } from "@/lib/tournaments/service";

describe("100-point scale", () => {
  it("shows a tenth of the stored points, with one decimal when needed", () => {
    expect([1000, 453, 7, 0, -50, -25, 150].map(shownPoints)).toEqual(["100", "45.3", "0.7", "0", "-5", "-2.5", "15"]);
  });
});

describe("daily puzzle streak", () => {
  it("counts days in a row up to today", () => {
    expect(streakLength(["2027-01-03", "2027-01-02", "2027-01-01", "2026-12-31"], "2027-01-03")).toBe(4);
  });
  it("is not broken by a day that isn't over yet, but by a missed one", () => {
    expect(streakLength(["2027-01-02", "2027-01-01"], "2027-01-03")).toBe(2);
    expect(streakLength(["2027-01-01"], "2027-01-03")).toBe(0);
    expect(streakLength(["2027-01-03", "2027-01-01"], "2027-01-03")).toBe(1);
    expect(streakLength([], "2027-01-03")).toBe(0);
  });
  it("earns 5, 10, 15 and 25 points at 7, 14, 21 and 30 days", () => {
    expect([0, 6, 7, 13, 14, 20, 21, 29, 30, 99].map(streakPoints)).toEqual([0, 0, 5, 5, 10, 10, 15, 15, 25, 25]);
  });
  it("starts with the January 2027 leaderboards", () => {
    expect(usesSmcStreak(new Date(Date.UTC(2026, 11, 28)))).toBe(false);
    expect(usesSmcStreak(new Date(Date.UTC(2027, 0, 1)))).toBe(true);
  });
});

describe("Chocolate Points in tournaments", () => {
  const p = (id: string, student = true) => ({ id, studentProfileId: student ? `s-${id}` : null });
  const rows = (...ids: string[]) => ids.map((id, i) => ({ id, rank: i + 1 }));
  const game = (whiteId: string, blackId: string | null, endReason: string | null = "mate") => ({ whiteId, blackId, status: "FINISHED", endReason });
  const who = (w: { id: string; firstPlace: boolean; bestSmc: boolean }[]) => w.map((x) => [x.id, x.firstPlace, x.bestSmc]);
  const active = (o: Record<string, boolean>) => new Map(Object.entries(o).map(([id, advanced]) => [`s-${id}`, { advanced }]));

  it("one point when the winner is also the Best SMC player", () => {
    expect(who(chocolateWinners(rows("a", "b"), [game("a", "b")], [p("a"), p("b")], active({ a: false, b: false })))).toEqual([["a", true, true]]);
  });
  it("an Advanced winner gets 1st place, the best other student gets Best SMC", () => {
    expect(who(chocolateWinners(rows("a", "b", "c"), [game("a", "b"), game("c", "b")], [p("a"), p("b"), p("c")], active({ a: true, b: true, c: false })))).toEqual([["a", true, false], ["c", false, true]]);
  });
  it("leaves out coaches, members without a batch and players who never played", () => {
    const games = [game("coach", "member"), game("b", "member"), game("noshow", "b", "noshow")];
    expect(who(chocolateWinners(rows("coach", "member", "noshow", "b"), games, [p("coach", false), p("member"), p("noshow"), p("b")], active({ noshow: false, b: false })))).toEqual([["b", false, true]]);
  });
  it("nobody when no student of a batch played", () => {
    expect(chocolateWinners(rows("x"), [game("x", null)], [p("x")], active({ x: false }))).toEqual([]);
  });
});
