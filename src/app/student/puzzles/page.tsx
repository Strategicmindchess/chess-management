import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { getActivePuzzle, getPuzzleSettings } from "@/lib/puzzles/service";
import { PuzzleHub } from "@/components/puzzles/puzzle-hub";

export const dynamic = "force-dynamic";

export default async function StudentPuzzlesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireRole([Role.STUDENT]);
  const { tab } = await searchParams;
  const profile = await prisma.studentProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!profile) return <div className="p-6 text-[#1a1714]">Profile not found.</div>;

  const [settings, active] = await Promise.all([getPuzzleSettings(), getActivePuzzle(profile.id)]);
  const initialTab = tab === "stats" || tab === "leaderboard" ? tab : "solve";

  return (
    <PuzzleHub
      levels={settings.levels}
      initialPuzzle={active}
      systemEnabled={settings.systemEnabled}
      initialTab={initialTab}
    />
  );
}
