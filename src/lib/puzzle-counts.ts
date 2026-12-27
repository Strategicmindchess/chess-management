/**
 * Puzzles that count for the student leaderboard: the ones solved on Lichess
 * (read from the student's Lichess account) plus the ones solved on the SMC
 * website (Puzzles page and live classroom).
 */
type PuzzleNumbers = { puzzleSolved: number; puzzleAttempts: number; smcPuzzleSolved: number; smcPuzzleAttempts: number };

export function puzzleTotals(s: PuzzleNumbers | null | undefined) {
  const lichess = s?.puzzleSolved ?? 0;
  const smc = s?.smcPuzzleSolved ?? 0;
  const solved = lichess + smc;
  const attempts = (s?.puzzleAttempts ?? 0) + (s?.smcPuzzleAttempts ?? 0);
  /** accuracy: 0–1 */
  return { lichess, smc, solved, attempts, accuracy: attempts > 0 ? solved / attempts : 0 };
}
