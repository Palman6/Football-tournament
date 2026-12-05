import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getCurrentEdition } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { POSITION_LABEL } from "@/lib/format";
import type { EntryView, MatchView, PlayerStatRow, SquadView, StandingRow } from "@/lib/types";
import { TeamBadge } from "@/components/TeamBadge";
import { MatchList } from "@/components/MatchRow";
import { Empty, SectionHeading } from "@/components/ui";

type Team = { id: string; name: string; short_name: string | null; logo_url: string | null; home_town: string | null; founded: number | null; bio: string | null };

// Asked for twice per page view (browser tab title, then the page), fetched once.
const getTeam = cache(async (id: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("teams").select("*").eq("id", id).maybeSingle();
  return data as Team | null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const t = await getTeam((await params).id);
  return { title: t?.name ?? "Team" };
}

const POS_ORDER = ["GK", "DF", "MF", "FW"];

export default async function TeamPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cat?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const [team, edition] = await Promise.all([getTeam(id), getCurrentEdition()]);
  if (!team) notFound();

  const supabase = await createClient();
  const { data: entryData } = await supabase.from("v_entries").select("*").eq("team_id", id)
    .eq("edition_id", edition?.id ?? "").order("category_sort");
  const entries = (entryData as EntryView[]) ?? [];
  const entry = entries.find((e) => e.category_id === sp.cat) ?? entries[0];

  let matches: MatchView[] = [];
  let squad: SquadView[] = [];
  let standing: StandingRow | null = null;
  let scorers: PlayerStatRow[] = [];
  if (entry) {
    const [m, s, st, sc] = await Promise.all([
      supabase.from("v_matches").select("*").or(`home_entry_id.eq.${entry.id},away_entry_id.eq.${entry.id}`).order("planned_kickoff_at"),
      supabase.from("v_squads").select("*").eq("team_entry_id", entry.id).order("jersey_no"),
      supabase.from("v_standings").select("*").eq("entry_id", entry.id).maybeSingle(),
      supabase.from("v_top_scorers").select("*").eq("team_entry_id", entry.id).order("goals", { ascending: false }).limit(3),
    ]);
    matches = (m.data as MatchView[]) ?? [];
    squad = (s.data as SquadView[]) ?? [];
    standing = st.data as StandingRow | null;
    scorers = (sc.data as PlayerStatRow[]) ?? [];
  }

  // Totals across every match this team has finished, including knockouts.
  const played = matches.filter((m) => m.status === "finished");
  const totals = played.reduce(
    (t, m) => {
      const home = m.home_entry_id === entry?.id;
      const gf = home ? m.home_score : m.away_score;
      const ga = home ? m.away_score : m.home_score;
      t.gf += gf; t.ga += ga;
      if (gf > ga) t.w++; else if (gf < ga) t.l++; else t.d++;
      if (ga === 0) t.cs++;
      return t;
    },
    { w: 0, d: 0, l: 0, gf: 0, ga: 0, cs: 0 },
  );
  const results = played.slice().reverse();
  const fixtures = matches.filter((m) => m.status !== "finished");

  const stats: [string, number | string][] = [
    ["Played", played.length], ["Won", totals.w], ["Drawn", totals.d], ["Lost", totals.l],
    ["Goals scored", totals.gf], ["Goals conceded", totals.ga], ["Clean sheets", totals.cs],
  ];

  return (
    <div className="space-y-8">
      <header className="flex items-center gap-5">
        <TeamBadge name={team.name} logo={team.logo_url} size="xl" />
        <div className="min-w-0">
          <h1 className="font-display text-4xl font-bold leading-none sm:text-5xl">{team.name}</h1>
          <p className="mt-2 text-muted">
            {[team.home_town, team.founded && `Founded ${team.founded}`, entry?.coach && `Coach: ${entry.coach}`].filter(Boolean).join(", ")}
          </p>
        </div>
      </header>

      {entries.length > 1 && (
        <nav aria-label="Category" className="flex flex-wrap gap-2">
          {entries.map((e) => (
            <Link key={e.id} href={`/teams/${id}?cat=${e.category_id}`} aria-current={e.id === entry?.id ? "page" : undefined}
              className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium ${
                e.id === entry?.id ? "border-ink bg-ink text-paper" : "border-line bg-surface"}`}>
              <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: e.badge_color }} />
              {e.category_name}
            </Link>
          ))}
        </nav>
      )}

      {team.bio && team.bio !== "Demo team" && <p className="max-w-prose leading-relaxed">{team.bio}</p>}

      {!entry ? (
        <Empty title="Not entered in this tournament" />
      ) : (
        <>
          <section>
            <SectionHeading>{entry.category_name}{entry.group_name ? `, ${entry.group_name}` : ""}</SectionHeading>
            <dl className="grid grid-cols-4 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-8">
              {standing && (
                <div className="bg-pitch px-3 py-3 text-pitch-ink">
                  <dt className="text-xs opacity-75">Position</dt>
                  <dd className="font-display text-3xl font-bold tabular">{standing.position}</dd>
                </div>
              )}
              {stats.map(([k, v]) => (
                <div key={k} className="bg-paper px-3 py-3">
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="font-display text-3xl font-bold tabular">{v}</dd>
                </div>
              ))}
            </dl>
            {scorers.length > 0 && (
              <p className="mt-3 text-sm text-muted">
                Top scorers: {scorers.map((s) => `${s.full_name} (${s.goals})`).join(", ")}
              </p>
            )}
          </section>

          <div className="grid gap-8 lg:grid-cols-2">
            <section>
              <SectionHeading>Squad</SectionHeading>
              {squad.length ? (
                <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
                  {[...squad].sort((a, b) => POS_ORDER.indexOf(a.position ?? "") - POS_ORDER.indexOf(b.position ?? "") || (a.jersey_no ?? 99) - (b.jersey_no ?? 99))
                    .map((p) => (
                      <li key={p.id}>
                        <Link href={`/players/${p.player_id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-paper">
                          <span className="w-7 font-display text-lg font-semibold tabular text-muted">{p.jersey_no ?? ""}</span>
                          <span className="min-w-0 flex-1 truncate font-medium">
                            {p.full_name}
                            {p.is_captain && <span className="ml-1.5 text-xs text-muted" title="Captain">(C)</span>}
                          </span>
                          <span className="text-sm text-muted">{p.position ? POSITION_LABEL[p.position] : ""}</span>
                        </Link>
                      </li>
                    ))}
                </ul>
              ) : <Empty title="Squad not announced yet" />}
            </section>

            <section className="space-y-6">
              {fixtures.length > 0 && (
                <div>
                  <SectionHeading>Fixtures</SectionHeading>
                  <MatchList matches={fixtures} showCategory={false} />
                </div>
              )}
              <div>
                <SectionHeading>Results</SectionHeading>
                {results.length ? <MatchList matches={results} showCategory={false} /> : <p className="text-sm text-muted">No matches played yet.</p>}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
