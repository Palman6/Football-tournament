import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { STAGE_LABEL } from "@/lib/format";
import type { Category, MatchView, StandingRow } from "@/lib/types";
import { CategoryTabs } from "@/components/CategoryTabs";
import { StandingsTable } from "@/components/StandingsTable";
import { MatchList } from "@/components/MatchRow";
import { LiveRefresher } from "@/components/LiveRefresher";
import { Empty, PageTitle, SectionHeading } from "@/components/ui";

const STAGE_ORDER = ["round_of_16", "quarter_final", "semi_final", "third_place", "final"];

/** The standings of one category: group tables, the overall table and the knockouts. Used by the public
    Standings page and by the admin's, which shows the edition chosen in the admin header. */
export async function StandingsView({ categories, category, view, basePath }: {
  categories: Category[];
  category: Category;
  view?: string;
  /** The page this is shown on; the category and Groups/Overall links point back to it. */
  basePath: string;
}) {
  const supabase = await createClient();
  const [{ data: rowData }, { data: koData }] = await Promise.all([
    supabase.from("v_standings").select("*").eq("category_id", category.id),
    supabase.from("v_matches").select("*").eq("category_id", category.id).order("planned_kickoff_at"),
  ]);
  const rows = (rowData as StandingRow[]) ?? [];
  const matches = (koData as MatchView[]) ?? [];
  const knockouts = matches.filter((m) => m.stage !== "group");

  const groups = [...new Map(rows.map((r) => [r.group_id ?? "none", { code: r.group_code, name: r.group_name }])).entries()]
    .sort((a, b) => (a[1].code ?? "").localeCompare(b[1].code ?? ""));
  const multiGroup = groups.length > 1;
  const overall = view === "overall" || !multiGroup;

  // Teams that go through: count group-position placeholders like "A1", "B2" used in the bracket.
  const placeholders = knockouts.flatMap((m) => [m.home_placeholder, m.away_placeholder]).filter(Boolean) as string[];
  const groupQualify = Math.max(0, ...placeholders.map((p) => /^[A-Z]+(\d+)$/i.exec(p)?.[1]).filter(Boolean).map(Number));
  const overallQualify = Math.max(0, ...placeholders.map((p) => /^P(\d+)$/i.exec(p)?.[1]).filter(Boolean).map(Number));

  const stages = STAGE_ORDER.filter((s) => knockouts.some((m) => m.stage === s));
  const viewHref = (v?: string) => `${basePath}?cat=${category.id}${v ? `&view=${v}` : ""}`;

  return (
    <div className="space-y-8">
      <LiveRefresher />
      <div>
        <PageTitle>Standings</PageTitle>
        <CategoryTabs categories={categories} activeId={category.id} basePath={basePath} />
      </div>

      {rows.length === 0 ? (
        <Empty title={`No teams in ${category.name} yet`} />
      ) : (
        <section>
          {multiGroup && (
            <div className="mb-4 inline-flex rounded-lg border border-line bg-surface p-0.5 text-sm" role="tablist">
              <Link href={viewHref()} role="tab" aria-selected={!overall}
                className={`rounded-md px-3 py-1.5 font-medium ${!overall ? "bg-ink text-paper" : "text-muted"}`}>
                Groups
              </Link>
              <Link href={viewHref("overall")} role="tab" aria-selected={overall}
                className={`rounded-md px-3 py-1.5 font-medium ${overall ? "bg-ink text-paper" : "text-muted"}`}>
                Overall
              </Link>
            </div>
          )}

          {overall ? (
            <StandingsTable matches={matches} rows={rows} positionKey={multiGroup ? "overall_position" : "position"} qualifyCount={multiGroup ? overallQualify : Math.max(groupQualify, overallQualify)} />
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              {groups.map(([gid, g]) => (
                <div key={gid}>
                  <h2 className="mb-2 font-display text-2xl font-semibold">{g.name ?? `Group ${g.code}`}</h2>
                  <StandingsTable rows={rows.filter((r) => (r.group_id ?? "none") === gid)} qualifyCount={groupQualify} matches={matches} compact />
                </div>
              ))}
            </div>
          )}

          <p className="mt-3 text-xs text-muted">
            Ranked by points, then goal difference, then goals scored.
            {(groupQualify > 0 || overallQualify > 0) && " A yellow bar marks the places that go through to the knockouts."}
          </p>
        </section>
      )}

      {stages.length > 0 && (
        <section>
          <SectionHeading>Knockouts</SectionHeading>
          <div className="space-y-5">
            {stages.map((s) => (
              <div key={s}>
                <h3 className="mb-2 font-medium text-muted">{STAGE_LABEL[s]}</h3>
                <MatchList matches={knockouts.filter((m) => m.stage === s)} showCategory={false} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
