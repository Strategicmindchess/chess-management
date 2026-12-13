// SMC Puzzle System — levels, complexity classes and scoring rules.
// Defaults follow the Phase 1 developer brief; admins can change them in
// Puzzle Management, which stores them in the `puzzle_settings` row.

import type { PuzzleComplexity } from "@/generated/prisma/client";

export const LEVEL_KEYS = ["EASIEST", "EASIER", "EASY", "NORMAL", "HARD", "HARDEST"] as const;
export type LevelKey = (typeof LEVEL_KEYS)[number];

export type PuzzleLevel = {
  key: LevelKey;
  label: string;
  /** Inclusive rating range a puzzle must fall in to be served at this level */
  minRating: number;
  maxRating: number;
  basePoints: number;
  enabled: boolean;
};

/** Our own 6 rating bands (Lichess's API only has 5 labels). */
export const DEFAULT_LEVELS: PuzzleLevel[] = [
  { key: "EASIEST", label: "Easiest", minRating: 400, maxRating: 899, basePoints: 1, enabled: true },
  { key: "EASIER", label: "Easier", minRating: 900, maxRating: 1199, basePoints: 2, enabled: true },
  { key: "EASY", label: "Easy", minRating: 1200, maxRating: 1499, basePoints: 3, enabled: true },
  { key: "NORMAL", label: "Normal", minRating: 1500, maxRating: 1799, basePoints: 5, enabled: true },
  { key: "HARD", label: "Hard", minRating: 1800, maxRating: 2199, basePoints: 8, enabled: true },
  { key: "HARDEST", label: "Hardest", minRating: 2200, maxRating: 3400, basePoints: 12, enabled: true },
];

export const COMPLEXITY_KEYS: PuzzleComplexity[] = [
  "MATE_IN_1",
  "MATE_IN_2",
  "FREE_CAPTURE",
  "SIMPLE_TACTIC",
  "STANDARD_COMBINATION",
  "ADVANCED_COMBINATION",
  "DEEP_CALCULATION",
];

export const COMPLEXITY_LABELS: Record<PuzzleComplexity, string> = {
  MATE_IN_1: "Mate in 1",
  MATE_IN_2: "Mate in 2",
  FREE_CAPTURE: "Free capture / hanging piece",
  SIMPLE_TACTIC: "Simple one-move tactic",
  STANDARD_COMBINATION: "Standard combination",
  ADVANCED_COMBINATION: "Advanced combination",
  DEEP_CALCULATION: "Deep calculation",
};

export const DEFAULT_MULTIPLIERS: Record<PuzzleComplexity, number> = {
  MATE_IN_1: 0.2,
  MATE_IN_2: 0.35,
  FREE_CAPTURE: 0.3,
  SIMPLE_TACTIC: 0.5,
  STANDARD_COMBINATION: 1.0,
  ADVANCED_COMBINATION: 1.25,
  DEEP_CALCULATION: 1.5,
};

/**
 * One final complexity class per puzzle, from its Lichess themes. The first
 * matching rule wins, so multipliers never stack (e.g. Mate + Fork is
 * simply "Mate in 2").
 */
export function classifyPuzzle(themes: string[]): PuzzleComplexity {
  const t = new Set(themes);
  if (t.has("mateIn1")) return "MATE_IN_1";
  if (t.has("mateIn2")) return "MATE_IN_2";
  if (t.has("hangingPiece")) return "FREE_CAPTURE";
  if (t.has("oneMove")) return "SIMPLE_TACTIC";
  if (t.has("veryLong") || t.has("mateIn4") || t.has("mateIn5")) return "DEEP_CALCULATION";
  if (t.has("long") || t.has("mateIn3")) return "ADVANCED_COMBINATION";
  return "STANDARD_COMBINATION";
}

/** Points = base points × multiplier, kept exact (4 decimals in the DB). */
export function computePoints(basePoints: number, multiplier: number): number {
  return Math.round(basePoints * multiplier * 10000) / 10000;
}

/** Display rule from the brief: one decimal place. */
export function formatPoints(points: number): string {
  return (Math.round(points * 10) / 10).toFixed(1);
}

/** Split Lichess theme ids ("mateIn2", "backRankMate") into readable words. */
export function themeLabel(theme: string): string {
  const spaced = theme.replace(/([a-z])([A-Z0-9])/g, "$1 $2");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
