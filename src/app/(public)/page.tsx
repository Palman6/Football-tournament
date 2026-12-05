import Link from "next/link";
import { getContext, getEventsByMatch } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { fmtDate, fmtLongDay, fmtTime, localDay, relativeMinutes, TBD_DAY } from "@/lib/format";
import { upcomingFirst } from "@/lib/match";
import type { MatchView, NewsItem } from "@/lib/types";
import { Scoreboard } from "@/components/Scoreboard";
import { MatchList } from "@/components/MatchRow";
import { LiveRefresher } from "@/components/LiveRefresher";
import { TeamBadge } from "@/components/TeamBadge";
import { CategoryBadge } from "@/components/CategoryBadge";
import { Empty, SectionHeading } from "@/components/ui";
import { GetInTouch } from "@/components/GetInTouch";

export default async function HomePage() {
  const { edition } = await getContext();
  if (!edition) {
    return <Empty title="No tournament yet">The schedule appears here once the organisers publish it.</Empty>;
  }

  const supabase = await createClient();
  const [{ data: matchData }, { data: newsData }] = await Promise.all([
    supabase.from("v_matches").select("*").eq("edition_id", edition.id).order("planned_kickoff_at").order("created_at"),
    supabase.from("news").select("*").eq("edition_id", edition.id).order("published_at", { ascending: false }).limit(3),
  ]);
  const matches = (matchData as MatchView[]) ?? [];
  const news = (newsData as NewsItem[]) ?? [];

  const live = matches.filter((m) => m.status === "live" || m.status === "half_time");
  const upcoming = matches.filter((m) => m.status === "scheduled" || m.status === "delayed");
  const next = upcoming[0];
  const today = localDay();
  const todays = upcomingFirst(matches.filter((m) => m.match_day === today));
  const recent = matches.filter((m) => m.status === "finished").slice(-4).reverse();
  const nextDay = !todays.length && next ? matches.filter((m) => m.match_day === next.match_day) : [];
  const events = await getEventsByMatch(todays.length ? todays : nextDay.length ? nextDay : recent);

  return (
    <div className="space-y-10">
      <LiveRefresher />

      {live.length > 0 ? (
        <section aria-label="Live now" className="space-y-3">
          {live.map((m) => <Scoreboard key={m.id} m={m} />)}
        </section>
      ) : next ? (
        <section aria-label="Next match">
          <Scoreboard m={next} />
        </section>
      ) : recent[0] ? (
        <section aria-label="Latest result">
          <Scoreboard m={recent[0]} />
        </section>
      ) : null}

      {next && live.length > 0 && (
        <section aria-label="Up next" className="flex items-center gap-4 rounded-lg border border-line bg-surface px-4 py-3">
          <div className="shrink-0">
            <div className="text-sm text-muted">Up next</div>
            <div className="font-display text-xl font-semibold tabular">{fmtTime(next.planned_kickoff_at)}</div>
          </div>
          <Link href={`/matches/${next.id}`} className="min-w-0 flex-1 hover:underline">
            <div className="flex items-center gap-2 truncate font-medium">
              <TeamBadge name={next.home_name} logo={next.home_logo} size="sm" />
              <span className="truncate">{next.home_name} v {next.away_name}</span>
              <TeamBadge name={next.away_name} logo={next.away_logo} size="sm" />
            </div>
            <CategoryBadge name={next.category_short ?? next.category_name} color={next.badge_color} />
          </Link>
          <div className="shrink-0 text-sm font-medium text-pitch dark:text-saffron">
            {relativeMinutes(next.planned_kickoff_at)}
          </div>
        </section>
      )}

      {todays.length > 0 ? (
        <section>
          <SectionHeading href={`/matches?day=${today}`} linkText="Full schedule">Today&rsquo;s matches</SectionHeading>
          <MatchList matches={todays} events={events} />
        </section>
      ) : nextDay.length > 0 ? (
        <section>
          <SectionHeading href={`/matches?day=${next!.match_day ?? TBD_DAY}`} linkText="Full schedule">
            {next!.planned_kickoff_at ? fmtLongDay(next!.planned_kickoff_at) : "Still to be scheduled"}
          </SectionHeading>
          <MatchList matches={nextDay} events={events} />
        </section>
      ) : recent.length > 0 ? (
        <section>
          <SectionHeading href="/matches" linkText="All matches">Latest results</SectionHeading>
          <MatchList matches={recent} events={events} />
        </section>
      ) : null}

      <section>
        <SectionHeading href="/news" linkText="All news">News</SectionHeading>
        {news.length ? (
          <div className="grid gap-4 sm:grid-cols-3">
            {news.map((n) => (
              <Link key={n.id} href={`/news/${n.id}`} className="group block">
                {n.cover_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={n.cover_url} alt="" loading="lazy" decoding="async" className="mb-3 aspect-[16/10] w-full rounded-lg object-cover" />
                ) : (
                  <div className="mb-3 h-1.5 w-12 rounded-full bg-saffron" aria-hidden />
                )}
                <h3 className="font-display text-xl font-semibold leading-tight group-hover:underline">{n.title}</h3>
                {n.summary && <p className="mt-1 line-clamp-2 text-sm text-muted">{n.summary}</p>}
                <p className="mt-1 text-xs text-muted">{fmtDate(n.published_at)}</p>
              </Link>
            ))}
          </div>
        ) : (
          <Empty title="No news yet" />
        )}
      </section>
      <GetInTouch />
    </div>
  );
}
