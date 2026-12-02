import { TeamDetail } from "@/components/admin/TeamDetail";

export default async function AdminTeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TeamDetail key={id} teamId={id} />;
}
