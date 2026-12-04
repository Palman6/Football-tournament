import Link from "next/link";
import type { Metadata } from "next";
import { getContext } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import type { PlayerStatRow } from "@/lib/types";
import { CategoryTabs } from "@/components/CategoryTabs";
import { TeamBadge } from "@/components/TeamBadge";
import { Empty, PageTitle, SectionHeading, TABLE_BOX, TABLE_HEAD, TABLE_STRIPE } from "@/components/ui";

export const metadata: Metadata = { title: "Stats" };

type Award = {
  id: string;
  title: string;
  note: string | null;
  player: { id: string; full_name: string; photo_url: string | null } | null;
  entry: { team: { id: string; name: string; logo_url: string | null } | null } | null;
};

function Leaderboard({
  rows,
  value,
  unit,
  extra,
  emptyText,
}: {
  rows: PlayerStatRow[];
  value: (r: PlayerStatRow) => React.ReactNode;
  unit: string;
  extra?: (r: PlayerStatRow) => React.ReactNode;
  emptyText: string;
}) {
  if (!rows.length) return <p className="text-sm text-muted">{emptyText}</p>;
  return (
    <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
      {rows.map((r, i) => (
        <li key={`${r.player_id}-${r.team_entry_id}`} className="flex items-center gap-3 px-4 py-2.5">
          <span className={`w-5 font-display text-lg font-semibold tabular ${i === 0 ? "text-ink" : "text-muted"}`}>{i + 1}</span>
          <TeamBadge name={r.team_name} logo={r.logo_url} size="sm" />
          <div className="min-w-0 flex-1">
            <Link href={`/players/${r.player_id}`} className="block truncate font-medium hover:underline">{r.full_name}</Link>
            <span className="block truncate text-xs text-muted">{r.team_name}{extra ? extra(r) : null}</span>
          </div>
          <span className="text-right">
            <span className="font-display text-2xl font-bold tabular">{value(r)}</span>
            <span className="sr-only"> {unit}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const sp = await searchParams;
  const { edition, categories, category } = await getContext(sp.cat);
  if (!edition || !category) return <Empty title="No tournament yet" />;

  const supabase = await createClient();
  const [scorers, assists, cards, awards] = await Promise.all([
    supabase.from("v_top_scorers").select("*").eq("category_id", category.id)
      .order("goals", { ascending: false }).order("penalties").order("full_name").limit(10),
    supabase.from("v_top_assists").select("*").eq("category_id", category.id)
      .order("assists", { ascending: false }).order("full_name").limit(10),
    supabase.from("v_discipline").select("*").eq("category_id", category.id)
      .order("reds", { ascending: false }).order("yellows", { ascending: false }).order("full_name").limit(15),
    supabase.from("awards").select("id,title,note,player:players(id,full_name,photo_url),entry:team_entries(team:teams(id,name,logo_url))").eq("category_id", category.id),
  ]);
  const scorerRows = (scorers.data as PlayerStatRow[]) ?? [];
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
              <div key={a.id} className="flex items-center gap-4 rounded-xl bg-saffron px-5 py-5 text-saffron-ink shadow-sm sm:last:odd:col-span-2">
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
                    <Link href={`/teams/${team.id}`} className="block font-display text-4xl font-bold uppercase leading-tight hover:underline">{team.name}</Link>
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

      <div className="grid gap-8 md:grid-cols-2">
        <section>
          <SectionHeading>Golden Boot</SectionHeading>
          <Leaderboard rows={scorerRows} value={(r) => r.goals} unit="goals"
            extra={(r) => (r.penalties ? `, ${r.penalties} pen.` : null)}
            emptyText="No goals scored yet." />
        </section>
        <section>
          <SectionHeading>Top assists</SectionHeading>
          <Leaderboard rows={(assists.data as PlayerStatRow[]) ?? []} value={(r) => r.assists} unit="assists"
            emptyText="No assists recorded yet." />
        </section>
      </div>

      <section>
        <SectionHeading>Cards</SectionHeading>
        {(cards.data as PlayerStatRow[])?.length ? (
          <div className={TABLE_BOX}>
            <table className="w-full text-sm">
              <thead>
                <tr className={TABLE_HEAD}>
                  <th scope="col" className="px-4 py-3 text-left font-semibold">Player</th>
                  <th scope="col" className="px-2 py-3 text-left font-semibold">Team</th>
                  <th scope="col" className="px-3 py-3 text-center font-semibold">
                    <span className="inline-block h-3.5 w-2.5 rounded-[2px] bg-saffron align-middle ring-1 ring-pitch-ink/70" aria-hidden /> <span className="sr-only">Yellow cards</span>
                  </th>
                  <th scope="col" className="px-4 py-3 text-center font-semibold">
                    <span className="inline-block h-3.5 w-2.5 rounded-[2px] bg-card-red align-middle ring-1 ring-pitch-ink/70" aria-hidden /> <span className="sr-only">Red cards</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(cards.data as PlayerStatRow[]).map((r) => (
                  <tr key={`${r.player_id}-${r.team_entry_id}`} className={TABLE_STRIPE}>
                    <td className="px-4 py-2.5"><Link href={`/players/${r.player_id}`} className="font-medium hover:underline">{r.full_name}</Link></td>
                    <td className="px-2 py-2.5 text-muted">{r.team_name}</td>
                    <td className="px-3 py-2.5 text-center font-display text-base font-semibold tabular">{r.yellows}</td>
                    <td className="px-4 py-2.5 text-center font-display text-base font-semibold tabular">{r.reds}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted">No cards shown yet.</p>
        )}
      </section>
    </div>
  );
}
