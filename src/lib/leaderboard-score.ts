/**
 * The student leaderboard is worked out on a 1,000-point scale and shown on a
 * 100-point scale: every number on screen (total and categories) is ÷ 10.
 */
export const SHOWN_MAX = 100;

/** 453 → "45.3", 1000 → "100", -50 → "-5". */
export function shownPoints(points: number): string {
  return String(Math.round(points) / 10);
}
