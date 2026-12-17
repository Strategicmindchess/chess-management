import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { TournamentRoom } from "@/components/tournaments/tournament-room";

export const dynamic = "force-dynamic";

export default async function TournamentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole([Role.ADMIN]);
  const { id } = await params;
  return <TournamentRoom id={id} base="/admin" isAdmin={true} />;
}
