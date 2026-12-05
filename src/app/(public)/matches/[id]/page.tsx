import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { fmtLongDay, fmtTime, legLabel, STAGE_LABEL } from "@/lib/format";
import type { MatchEventView, MatchView, NewsItem } from "@/lib/types";
import { Scoreboard } from "@/components/Scoreboard";
import { LiveRefresher } from "@/components/LiveRefresher";
import { SectionHeading } from "@/components/ui";

// Asked for twice per page view (browser tab title, then the page), fetched once.
const getMatch = cache(async (id: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("v_matches").select("*").eq("id", id).maybeSingle();
  return data as MatchView | null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const m = await getMatch((await params).id);
  return { title: m ? `${m.home_name} v ${m.away_name}` : "Match" };
}

const EVENT_ICON: Record<string, React.ReactNode> = {
  goal: <span aria-label="Goal">⚽</span>,
  penalty_goal: <span aria-label="Penalty goal">⚽</span>,
  own_goal: <span aria-label="Own goal">⚽</span>,
  yellow: <span aria-label="Yellow card" className="inline-block h-4 w-3 rounded-[2px] bg-saffron" />,
  red: <span aria-label="Red card" className="inline-block h-4 w-3 rounded-[2px] bg-card-red" />,
};

function eventText(e: MatchEventView) {
  const name = e.player_name ?? "Unknown player";
  if (e.type === "penalty_goal") return `${name} (pen.)`;
  if (e.type === "own_goal") return `${name} (o.g.)`;
  return name;
}

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [m, { data: evData }, { data: newsData }] = await Promise.all([
    getMatch(id),
    supabase.from("v_match_events").select("*").eq("match_id", id).order("minute", { ascending: true, nullsFirst: false }).order("created_at"),
    supabase.from("news").select("id,title,type,published_at").eq("match_id", id).order("published_at", { ascending: false }),
  ]);
  if (!m) notFound();
  const events = (evData as MatchEventView[]) ?? [];
  const reports = (newsData as Pick<NewsItem, "id" | "title" | "type" | "published_at">[]) ?? [];

  // An own goal is recorded against the scorer's team, but shown on the side it counted for.
  const sideOf = (e: MatchEventView) => {
    const home = e.team_entry_id === m.home_entry_id;
    return e.type === "own_goal" ? (home ? "away" : "home") : home ? "home" : "away";
  };

  const info: [string, React.ReactNode][] = [
    ["Kick-off", m.planned_kickoff_at ? `${fmtLongDay(m.planned_kickoff_at)}, ${fmtTime(m.planned_kickoff_at)}` : "To be decided"],
    ["Category", m.category_name],
    ["Stage", [m.stage === "group" ? (m.group_name ?? "Group stage") : STAGE_LABEL[m.stage], legLabel(m)].filter(Boolean).join(", ")],
    ["Match length", `2 × ${m.half_length_minutes} minutes`],
    ...(m.referee ? ([["Referee", m.referee]] as [string, string][]) : []),
  ];

  return (
    <div className="space-y-8">
      <LiveRefresher matchId={m.id} />
      <Scoreboard m={m} linked={false} />

      {m.notes && <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">{m.notes}</p>}

      <div className="grid gap-8 md:grid-cols-[1fr_18rem]">
        <section>
          <SectionHeading>Match events</SectionHeading>
          {events.length ? (
            <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
              {events.map((e) => {
                const side = sideOf(e);
                const isGoal = e.type === "goal" || e.type === "penalty_goal" || e.type === "own_goal";
                return (
                  <li key={e.id} className={`flex items-center gap-3 px-4 py-2.5 ${side === "away" ? "flex-row-reverse text-right" : ""}`}>
                    <span className="w-10 shrink-0 text-center font-display text-lg font-semibold tabular text-muted">
                      {e.minute != null ? `${e.minute}'` : ""}
                    </span>
                    <span className="flex w-5 shrink-0 justify-center">{EVENT_ICON[e.type]}</span>
                    <span className="min-w-0">
                      <span className={isGoal ? "font-semibold" : ""}>
                        {e.player_id ? <Link href={`/players/${e.player_id}`} className="hover:underline">{eventText(e)}</Link> : eventText(e)}
                      </span>
                      {e.assist_name && <span className="block text-sm text-muted">Assist: {e.assist_name}</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="text-muted">
              {m.status === "scheduled" || m.status === "delayed"
                ? "Goals and cards appear here as soon as the match starts."
                : "No goals or cards recorded."}
            </p>
          )}
        </section>

        <aside className="space-y-6">
          <section>
            <SectionHeading>Match info</SectionHeading>
            <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-sm text-sm">
              {info.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 px-4 py-2.5">
                  <dt className="shrink-0 text-muted">{k}</dt>
                  <dd className="text-right font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
          {reports.length > 0 && (
            <section>
              <SectionHeading>Reports</SectionHeading>
              <ul className="space-y-2">
                {reports.map((r) => (
                  <li key={r.id}><Link href={`/news/${r.id}`} className="font-medium hover:underline">{r.title}</Link></li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
