import Link from "next/link";
import type { Metadata } from "next";
import { getContext } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import type { EntryView } from "@/lib/types";
import { CategoryTabs } from "@/components/CategoryTabs";
import { TeamBadge } from "@/components/TeamBadge";
import { Empty, PageTitle } from "@/components/ui";

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const sp = await searchParams;
  const { edition, categories, category } = await getContext(sp.cat);
  if (!edition || !category) return <Empty title="No tournament yet" />;

  const supabase = await createClient();
  const { data } = await supabase.from("v_entries").select("*").eq("category_id", category.id).order("group_code").order("name");
  const entries = (data as EntryView[]) ?? [];
  const groups = [...new Set(entries.map((e) => e.group_name ?? ""))];

  return (
    <div>
      <PageTitle sub={`${entries.length} teams in ${category.name}`}>Teams</PageTitle>
      <CategoryTabs categories={categories} activeId={category.id} basePath="/teams" />
      <div className="mt-6 space-y-8">
        {entries.length === 0 && <Empty title={`No teams in ${category.name} yet`} />}
        {groups.map((g) => (
          <section key={g || "none"}>
            {groups.length > 1 && <h2 className="mb-3 font-display text-2xl font-semibold">{g || "No group"}</h2>}
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {entries.filter((e) => (e.group_name ?? "") === g).map((e) => (
                <li key={e.id}>
                  <Link
                    href={`/teams/${e.team_id}?cat=${category.id}`}
                    className="flex h-full flex-col items-center gap-3 rounded-lg border border-line bg-surface px-3 py-5 text-center hover:border-muted"
                  >
                    <TeamBadge name={e.name} logo={e.logo_url} size="lg" />
                    <span className="font-display text-lg font-semibold leading-tight">{e.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
