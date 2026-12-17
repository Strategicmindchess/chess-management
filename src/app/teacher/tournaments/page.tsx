import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { listTournamentsAction } from "@/actions/tournament-actions";
import { TournamentLobby } from "@/components/tournaments/tournament-lobby";

export const dynamic = "force-dynamic";

export default async function TournamentsPage() {
  await requireRole([Role.TEACHER]);
  const r = await listTournamentsAction();
  return <TournamentLobby base="/teacher" isAdmin={false} initial={r.ok ? r.data : null} />;
}
