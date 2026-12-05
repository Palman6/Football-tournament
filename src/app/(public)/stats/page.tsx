import Link from "next/link";
import type { Metadata } from "next";
import { getContext } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import type { MatchView, PlayerStatRow } from "@/lib/types";
import { CategoryTabs } from "@/components/CategoryTabs";
import { StatTabs } from "@/components/StatTabs";
import { PlayerLeaderboard, TeamLeaderboard, type TeamStat } from "@/components/Leaderboard";
import { METRICS, PAGE_SIZE, type Metric } from "@/lib/stats";
import { Empty, PageTitle, SectionHeading } from "@/components/ui";

export const metadata: Metadata = { title: "Stats" };

type Award = {
  id: string;
  title: string;
  note: string | null;
  player: { id: string; full_name: string; photo_url: string | null } | null;
  entry: { team: { id: string; name: string; logo_url: string | null } | null } | null;
};

/** Matches a team finished without conceding. Counted per team: the site does not record who kept goal. */
function cleanSheets(matches: Pick<MatchView, "home_entry_id" | "away_entry_id" | "home_team_id" | "away_team_id" | "home_name" | "away_name" | "home_logo" | "away_logo" | "home_score" | "away_score">[]) {
  const rows = new Map<string, TeamStat>();
  for (const m of matches) {
    const sides = [
      { id: m.home_entry_id, team: m.home_team_id, name: m.home_name, logo: m.home_logo, against: m.away_score },
      { id: m.away_entry_id, team: m.away_team_id, name: m.away_name, logo: m.away_logo, against: m.home_score },
    ];
    for (const s of sides) {
      if (!s.id) continue;
      const row = rows.get(s.id) ?? { entry_id: s.id, team_id: s.team, name: s.name, logo: s.logo, played: 0, value: 0 };
      row.played++;
      if (s.against === 0) row.value++;
      rows.set(s.id, row);
    }
  }
  return [...rows.values()].filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value || a.played - b.played || a.name.localeCompare(b.name));
}

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const sp = await searchParams;
  const { edition, categories, category } = await getContext(sp.cat);
  if (!edition || !category) return <Empty title="No tournament yet" />;

  const supabase = await createClient();
  // The first ten of a leaderboard, and how many there are in all. Further tens are fetched when asked for.
  const firstPage = (metric: Metric) => {
    let q = supabase.from(METRICS[metric].view).select("*", { count: "exact" }).eq("category_id", category.id)
      .gt(metric, 0).order(metric, { ascending: false });
    METRICS[metric].ties.forEach((c) => { q = q.order(c); });
    return q.range(0, PAGE_SIZE - 1);
  };
  const [scorers, assists, yellows, reds, finished, awards] = await Promise.all([
    firstPage("goals"), firstPage("assists"), firstPage("yellows"), firstPage("reds"),
    supabase.from("v_matches")
      .select("home_entry_id,away_entry_id,home_team_id,away_team_id,home_name,away_name,home_logo,away_logo,home_score,away_score")
      .eq("category_id", category.id).eq("status", "finished"),
    supabase.from("awards").select("id,title,note,player:players(id,full_name,photo_url),entry:team_entries(team:teams(id,name,logo_url))").eq("category_id", category.id),
  ]);
  const board = (metric: Metric, res: { data: unknown; count: number | null }, emptyText: string) => (
    <PlayerLeaderboard key={`${category.id}-${metric}`} metric={metric} categoryId={category.id}
      initial={(res.data as PlayerStatRow[]) ?? []} total={res.count ?? 0} emptyText={emptyText} />
  );
  const cleanRows = cleanSheets((finished.data as MatchView[]) ?? []);
  const awardRows = (awards.data as unknown as Award[]) ?? [];
  // Team awards (no player chosen) come first, then individual ones.
  const byTitle = (a: Award, b: Award) => a.title.localeCompare(b.title);
  const teamAwards = awardRows.filter((a) => !a.player).sort(byTitle);
  const playerAwards = awardRows.filter((a) => a.player).sort(byTitle);

  return (
    <div className="space-y-8">
      <div>
        <PageTitle>Stats</PageTitle>
        <CategoryTabs categories={categories} activeId={category.id} basePath="/stats" />
      </div>

      {teamAwards.length > 0 && (
        <section aria-label="Team awards" className="grid gap-3 sm:grid-cols-2">
          {teamAwards.map((a) => {
            const team = a.entry?.team ?? null;
            return (
              <div key={a.id} className="flex min-w-0 items-center gap-4 rounded-xl bg-saffron px-5 py-5 text-saffron-ink shadow-sm sm:last:odd:col-span-2">
                {team?.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={team.logo_url} alt="" className="h-20 w-20 shrink-0 rounded-full bg-white object-contain ring-2 ring-saffron-ink/30" />
                ) : (
                  <span aria-hidden className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-saffron-ink/10">
                    <svg viewBox="0 0 24 24" className="h-10 w-10" fill="currentColor">
                      <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
                      <path d="M7 6H4.500v1.500A3 3 0 0 0 7.500 10.500M17 6h2.500v1.500a3 3 0 0 1-3 3" fill="none" stroke="currentColor" strokeWidth="1.5" />
                      <rect x="11" y="13.500" width="2" height="4.500" />
                      <rect x="8" y="18" width="8" height="2" rx="0.500" />
                    </svg>
                  </span>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold uppercase tracking-widest">Team award · {a.title}</div>
                  {team ? (
                    <Link href={`/teams/${team.id}`} className="block break-words font-display text-3xl font-bold uppercase leading-tight hover:underline sm:text-4xl">{team.name}</Link>
                  ) : (
                    <div className="font-display text-4xl font-bold leading-tight">To be announced</div>
                  )}
                  {a.note && <div className="text-sm">{a.note}</div>}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {playerAwards.length > 0 && (
        <section>
          <SectionHeading>Individual awards</SectionHeading>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {playerAwards.map((a) => {
              const team = a.entry?.team ?? null;
              const player = a.player!;
              return (
                <div key={a.id} className="flex items-center gap-3 rounded-xl border border-line border-l-4 border-l-pitch bg-surface px-4 py-3 dark:border-l-saffron">
                  {player.photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={player.photo_url} alt="" loading="lazy" decoding="async" className="h-14 w-14 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-pitch font-display text-2xl font-bold text-pitch-ink">★</span>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold uppercase tracking-wide text-pitch dark:text-saffron">{a.title}</div>
                    <Link href={`/players/${player.id}`} className="block truncate font-display text-2xl font-bold leading-tight hover:underline">{player.full_name}</Link>
                    <div className="truncate text-sm text-muted">{[team?.name, a.note].filter(Boolean).join(" · ")}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <StatTabs
        tabs={[
          { id: "goals", label: "Goals", title: "Top scorers", content: board("goals", scorers, "No goals scored yet.") },
          { id: "assists", label: "Assists", title: "Top assists", content: board("assists", assists, "No assists recorded yet.") },
          { id: "cs", label: "CS", title: "Clean sheets", content: (
            <TeamLeaderboard key={category.id} rows={cleanRows} categoryId={category.id} unit="clean sheets" emptyText="No clean sheets yet." />
          ) },
          { id: "yellow", label: "Yellow", title: "Yellow cards", content: board("yellows", yellows, "No yellow cards shown yet.") },
          { id: "red", label: "Red", title: "Red cards", content: board("reds", reds, "No red cards shown yet.") },
        ]}
      />
    </div>
  );
}
