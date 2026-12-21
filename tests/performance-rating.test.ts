import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("server-only", () => ({}));
const { performanceRating } = await import("@/lib/tournaments/service");

describe("tournament performance rating", () => {
  it("is null before any game is played", () => {
    expect(performanceRating([])).toBeNull();
  });
  it("is the opponents' average when wins and losses balance", () => {
    expect(performanceRating([{ oppRating: 1600, score: 1 }, { oppRating: 1400, score: 0 }])).toBe(1500);
  });
  it("adds 400 per game won above even (Lichess linear method)", () => {
    expect(performanceRating([{ oppRating: 1500, score: 1 }, { oppRating: 1700, score: 1 }])).toBe(2000);
    expect(performanceRating([{ oppRating: 1500, score: 0 }])).toBe(1100);
  });
  it("counts draws as even", () => {
    expect(performanceRating([{ oppRating: 1800, score: 0.5 }, { oppRating: 1600, score: 1 }])).toBe(1900);
  });
});
