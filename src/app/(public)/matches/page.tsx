import Link from "next/link";
import type { Metadata } from "next";
import { getContext, getEventsByMatch } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { fmtMatchDay, localDay, TBD_DAY } from "@/lib/format";
import { upcomingFirst } from "@/lib/match";
import type { MatchView } from "@/lib/types";
import { CategoryTabs } from "@/components/CategoryTabs";
import { MatchList } from "@/components/MatchRow";
import { LiveRefresher } from "@/components/LiveRefresher";
import { Empty, PageTitle } from "@/components/ui";

export const metadata: Metadata = { title: "Matches" };

export default async function MatchesPage({ searchParams }: { searchParams: Promise<{ day?: string; cat?: string }> }) {
  const sp = await searchParams;
  const { edition, categories } = await getContext();
  if (!edition) return <Empty title="No tournament yet" />;

  const supabase = await createClient();
  let q = supabase.from("v_matches").select("*").eq("edition_id", edition.id).order("planned_kickoff_at").order("created_at");
  if (sp.cat) q = q.eq("category_id", sp.cat);
  const { data } = await q;
  const matches = (data as MatchView[]) ?? [];

  // Matches without a date get a tab of their own, after the days.
  const dated = [...new Set(matches.map((m) => m.match_day).filter((d): d is string => !!d))];
  const days = matches.some((m) => !m.match_day) ? [...dated, TBD_DAY] : dated;
  const today = localDay();
  const day =
    (sp.day && days.includes(sp.day) && sp.day) ||
    (dated.includes(today) ? today : dated.find((d) => d > today) ?? dated[dated.length - 1] ?? days[0]);
  const dayMatches = upcomingFirst(matches.filter((m) => (m.match_day ?? TBD_DAY) === day));
  const events = await getEventsByMatch(dayMatches);

  return (
    <div>
      <LiveRefresher />
      <PageTitle>Matches</PageTitle>

      <div className="space-y-3">
        <CategoryTabs categories={categories} activeId={sp.cat ?? null} basePath="/matches" params={{ day }} allLabel="All categories" />

        {days.length > 0 && (
          <nav aria-label="Match day" className="scroll-strip -mx-4 px-4">
            <ul className="flex border-b border-line">
              {days.map((d, i) => {
                const q = new URLSearchParams({ day: d });
                if (sp.cat) q.set("cat", sp.cat);
                const active = d === day;
                return (
                  <li key={d}>
                    <Link
                      href={`/matches?${q}`}
                      aria-current={active ? "page" : undefined}
                      className={`-mb-px block whitespace-nowrap border-b-[3px] px-4 pb-2 pt-1 text-center ${
                        active ? "border-pitch dark:border-saffron" : "border-transparent text-muted hover:text-ink"
                      }`}
                    >
                      <span className="block font-display text-lg font-semibold leading-tight">{d === TBD_DAY ? "TBD" : `Day ${i + 1}`}</span>
                      <span className="block text-xs">{d === TBD_DAY ? "No date yet" : d === today ? "Today" : fmtMatchDay(d)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>

      <div className="mt-5">
        {dayMatches.length ? (
          <>
            <p className="mb-3 text-sm text-muted">
              {day === TBD_DAY ? "Date to be decided" : fmtMatchDay(day!)}, {dayMatches.length} {dayMatches.length === 1 ? "match" : "matches"}
            </p>
            <MatchList matches={dayMatches} showCategory={!sp.cat} events={events} />
          </>
        ) : (
          <Empty title="No matches scheduled">Check back once the organisers publish the schedule.</Empty>
        )}
      </div>
    </div>
  );
}
