import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { listTournamentsAction } from "@/actions/tournament-actions";
import { TournamentLobby } from "@/components/tournaments/tournament-lobby";

export const dynamic = "force-dynamic";

export default async function TournamentsPage() {
  await requireRole([Role.ADMIN]);
  const r = await listTournamentsAction();
  return <TournamentLobby base="/admin" isAdmin={true} initial={r.ok ? r.data : null} />;
}
