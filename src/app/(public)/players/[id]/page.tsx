import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getCurrentEdition } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { ageOn, fmtDay, POSITION_LABEL } from "@/lib/format";
import type { MatchEventView, MatchView } from "@/lib/types";
import { TeamBadge } from "@/components/TeamBadge";
import { SectionHeading } from "@/components/ui";

type Player = { id: string; full_name: string; dob: string | null; position: string | null; photo_url: string | null; bio: string | null };
type SquadRow = {
  id: string; jersey_no: number | null; is_captain: boolean; team_entry_id: string;
  entry: { id: string; team: { id: string; name: string; logo_url: string | null }; category: { id: string; name: string; edition_id: string; badge_color: string } };
};

// Asked for twice per page view (browser tab title, then the page), fetched once.
const getPlayer = cache(async (id: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("players").select("*").eq("id", id).maybeSingle();
  return data as Player | null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const p = await getPlayer((await params).id);
  return { title: p?.full_name ?? "Player" };
}

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const player = await getPlayer(id);
  if (!player) notFound();

  const edition = await getCurrentEdition();
  const supabase = await createClient();
  const [{ data: squadData }, { data: evData }, { data: astData }] = await Promise.all([
    supabase.from("squad_entries")
      .select("id,jersey_no,is_captain,team_entry_id,entry:team_entries(id,team:teams(id,name,logo_url),category:categories(id,name,edition_id,badge_color))")
      .eq("player_id", id),
    supabase.from("v_match_events").select("*").eq("player_id", id),
    supabase.from("v_match_events").select("*").eq("assist_player_id", id),
  ]);
  const squads = ((squadData as unknown as SquadRow[]) ?? []).filter((s) => s.entry?.category?.edition_id === edition?.id);
  const events = (evData as MatchEventView[]) ?? [];
  const assistEvents = (astData as MatchEventView[]) ?? [];

  const matchIds = [...new Set([...events, ...assistEvents].map((e) => e.match_id))];
  const { data: matchData } = matchIds.length
    ? await supabase.from("v_matches").select("*").in("id", matchIds).eq("edition_id", edition?.id ?? "")
    : { data: [] };
  const matches = new Map(((matchData as MatchView[]) ?? []).map((m) => [m.id, m]));
  const inEdition = (e: MatchEventView) => matches.has(e.match_id);

  const goals = events.filter((e) => inEdition(e) && (e.type === "goal" || e.type === "penalty_goal")).length;
  const assists = assistEvents.filter(inEdition).length;
  const yellows = events.filter((e) => inEdition(e) && e.type === "yellow").length;
  const reds = events.filter((e) => inEdition(e) && e.type === "red").length;

  const age = ageOn(player.dob);
  const primary = squads[0];
  const timeline = [...matches.values()].sort((a, b) => a.planned_kickoff_at.localeCompare(b.planned_kickoff_at));

  const describe = (m: MatchView) => {
    const mine = events.filter((e) => e.match_id === m.id);
    const parts = [
      ...mine.filter((e) => e.type === "goal" || e.type === "penalty_goal").map((e) => `Goal ${e.minute ?? ""}'`),
      ...mine.filter((e) => e.type === "own_goal").map((e) => `Own goal ${e.minute ?? ""}'`),
      ...assistEvents.filter((e) => e.match_id === m.id).map((e) => `Assist ${e.minute ?? ""}'`),
      ...mine.filter((e) => e.type === "yellow").map((e) => `Yellow card ${e.minute ?? ""}'`),
      ...mine.filter((e) => e.type === "red").map((e) => `Red card ${e.minute ?? ""}'`),
    ];
    return parts.join(", ");
  };

  return (
    <div className="space-y-8">
      <header className="flex items-center gap-5">
        {player.photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={player.photo_url} alt="" className="h-24 w-24 rounded-full object-cover" />
        ) : (
          <span aria-hidden className="flex h-24 w-24 items-center justify-center rounded-full bg-pitch font-display text-4xl font-bold text-pitch-ink">
            {primary?.jersey_no ?? player.full_name[0]}
          </span>
        )}
        <div className="min-w-0">
          <h1 className="font-display text-4xl font-bold leading-none sm:text-5xl">{player.full_name}</h1>
          <p className="mt-2 text-muted">
            {[player.position && POSITION_LABEL[player.position], age != null && `${age} years old`].filter(Boolean).join(", ")}
          </p>
        </div>
      </header>

      {squads.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {squads.map((s) => (
            <li key={s.id}>
              <Link href={`/teams/${s.entry.team.id}?cat=${s.entry.category.id}`}
                className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 hover:border-muted">
                <TeamBadge name={s.entry.team.name} logo={s.entry.team.logo_url} size="md" />
                <span>
                  <span className="block font-medium">{s.entry.team.name}</span>
                  <span className="block text-xs text-muted">
                    {s.entry.category.name}{s.jersey_no != null ? `, No. ${s.jersey_no}` : ""}{s.is_captain ? ", Captain" : ""}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <section>
        <SectionHeading>This tournament</SectionHeading>
        <dl className="grid grid-cols-4 gap-px overflow-hidden rounded-lg border border-line bg-line">
          {([["Goals", goals], ["Assists", assists], ["Yellow cards", yellows], ["Red cards", reds]] as const).map(([k, v]) => (
            <div key={k} className="bg-paper px-3 py-3">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="font-display text-3xl font-bold tabular">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {timeline.length > 0 && (
        <section>
          <SectionHeading>Match by match</SectionHeading>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
            {timeline.map((m) => (
              <li key={m.id}>
                <Link href={`/matches/${m.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2.5 hover:bg-paper">
                  <span className="font-medium">
                    {m.home_name} <span className="font-display tabular">{m.home_score}–{m.away_score}</span> {m.away_name}
                  </span>
                  <span className="text-sm text-muted">{describe(m)}, {fmtDay(m.planned_kickoff_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {player.bio && player.bio !== "Demo player" && <p className="max-w-prose leading-relaxed">{player.bio}</p>}
    </div>
  );
}
