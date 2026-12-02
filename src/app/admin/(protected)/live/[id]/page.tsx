import { LiveControl } from "@/components/admin/LiveControl";

export default async function LivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LiveControl matchId={id} />;
}
