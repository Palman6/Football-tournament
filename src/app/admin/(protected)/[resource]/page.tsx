import { notFound } from "next/navigation";
import { RESOURCES } from "@/lib/admin/resources";
import { CrudManager } from "@/components/admin/CrudManager";

export default async function ResourcePage({ params }: { params: Promise<{ resource: string }> }) {
  const { resource } = await params;
  if (!RESOURCES[resource]) notFound();
  return <CrudManager key={resource} resourceKey={resource} />;
}
