import { getCategories, getSelectedEdition } from "@/lib/data";
import { StandingsView } from "@/components/StandingsView";
import { Empty } from "@/components/ui";

/** The same tables visitors see, for the edition chosen in the admin header. */
export default async function AdminStandingsPage({ searchParams }: { searchParams: Promise<{ cat?: string; view?: string }> }) {
  const sp = await searchParams;
  const edition = await getSelectedEdition();
  const categories = edition ? await getCategories(edition.id) : [];
  const category = categories.find((c) => c.id === sp.cat) ?? categories[0] ?? null;
  if (!category) return <Empty title="No categories in this edition yet">Add one under Categories, then its teams under Teams.</Empty>;
  return <StandingsView categories={categories} category={category} view={sp.view} basePath="/admin/standings" />;
}
