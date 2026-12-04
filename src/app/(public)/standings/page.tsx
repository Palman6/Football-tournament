import type { Metadata } from "next";
import { getContext } from "@/lib/data";
import { StandingsView } from "@/components/StandingsView";
import { Empty } from "@/components/ui";

export const metadata: Metadata = { title: "Standings" };

export default async function StandingsPage({ searchParams }: { searchParams: Promise<{ cat?: string; view?: string }> }) {
  const sp = await searchParams;
  const { edition, categories, category } = await getContext(sp.cat);
  if (!edition || !category) return <Empty title="No tournament yet" />;
  return <StandingsView categories={categories} category={category} view={sp.view} basePath="/standings" />;
}
