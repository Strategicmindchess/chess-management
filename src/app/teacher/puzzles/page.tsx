import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { getActivePuzzle, getPuzzleSettings } from "@/lib/puzzles/service";
import { PuzzleHub } from "@/components/puzzles/puzzle-hub";

export const dynamic = "force-dynamic";

/** Coaches solve the same SMC puzzles and share the puzzle leaderboard. */
export default async function TeacherPuzzlesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireRole([Role.TEACHER]);
  const { tab } = await searchParams;
  const [settings, active] = await Promise.all([getPuzzleSettings(), getActivePuzzle(user.id)]);
  const initialTab = tab === "stats" || tab === "leaderboard" ? tab : "solve";
  return <PuzzleHub levels={settings.levels} initialPuzzle={active} systemEnabled={settings.systemEnabled} initialTab={initialTab} />;
}
