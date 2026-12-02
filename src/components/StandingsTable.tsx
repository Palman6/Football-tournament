import Link from "next/link";
import { TeamBadge } from "./TeamBadge";
import { TABLE_BOX, TABLE_HEAD, TABLE_STRIPE } from "./ui";
import { winnerSide } from "@/lib/match";
import type { MatchView, StandingRow } from "@/lib/types";

type Result = "W" | "D" | "L";
type NextOpponent = { matchId: string; name: string; logo: string | null };

const RESULT_STYLE: Record<Result, string> = { W: "bg-win", D: "bg-muted", L: "bg-loss" };
const RESULT_LABEL: Record<Result, string> = { W: "Win", D: "Draw", L: "Loss" };

/** Last five results (oldest first) and next opponent for every team, from a category's matches in kick-off order. */
export function teamForm(matches: MatchView[]) {
  const form: Record<string, Result[]> = {};
  const next: Record<string, NextOpponent> = {};
  for (const m of matches) {
    if (!m.home_entry_id || !m.away_entry_id) continue;
    if (m.status === "finished") {
      const w = winnerSide(m);
      (form[m.home_entry_id] ??= []).push(w === null ? "D" : w === "home" ? "W" : "L");
      (form[m.away_entry_id] ??= []).push(w === null ? "D" : w === "away" ? "W" : "L");
    } else if (m.status !== "postponed") {
      next[m.home_entry_id] ??= { matchId: m.id, name: m.away_name, logo: m.away_logo };
      next[m.away_entry_id] ??= { matchId: m.id, name: m.home_name, logo: m.home_logo };
    }
  }
  for (const id in form) form[id] = form[id]!.slice(-5);
  return { form, next };
}

export function StandingsTable({
  rows,
  positionKey = "position",
  qualifyCount = 0,
  compact = false,
  matches,
}: {
  rows: StandingRow[];
  positionKey?: "position" | "overall_position";
  qualifyCount?: number;
  compact?: boolean;
  /** The category's matches in kick-off order; adds the Form and Next columns. */
  matches?: MatchView[];
}) {
  const sorted = [...rows].sort((a, b) => a[positionKey] - b[positionKey]);
  const extra = matches ? teamForm(matches) : null;
  const num = "px-3 py-3.5 text-center tabular";
  const head = "px-3 py-3 text-center font-semibold";
  return (
    <div className={TABLE_BOX}>
      <table className="w-full min-w-[20rem] text-sm">
        <thead>
          <tr className={TABLE_HEAD}>
            <th scope="col" className="w-12 py-3 pl-4 pr-2 text-left font-semibold">Pos</th>
            <th scope="col" className="py-3 text-left font-semibold">Club</th>
            <th scope="col" className={head} title="Played">PL</th>
            {!compact && <th scope="col" className={head} title="Won">W</th>}
            {!compact && <th scope="col" className={head} title="Drawn">D</th>}
            {!compact && <th scope="col" className={head} title="Lost">L</th>}
            {!compact && <th scope="col" className={`${head} hidden sm:table-cell`} title="Goals for">GF</th>}
            {!compact && <th scope="col" className={`${head} hidden sm:table-cell`} title="Goals against">GA</th>}
            <th scope="col" className={head} title="Goal difference">GD</th>
            <th scope="col" className={head} title="Points">PTS</th>
            {extra && <th scope="col" className={head} title="Last five matches, most recent on the right">Form</th>}
            {extra && !compact && <th scope="col" className={`${head} pr-4`} title="Next opponent">Next</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {sorted.map((r) => {
            const pos = r[positionKey];
            const qualifies = pos <= qualifyCount;
            const form = extra?.form[r.entry_id] ?? [];
            const next = extra?.next[r.entry_id];
            return (
              <tr key={r.entry_id} className={TABLE_STRIPE}>
                <td className={`py-3.5 pl-4 font-display text-lg font-semibold tabular ${qualifies ? "border-l-[3px] border-saffron pl-[13px]" : ""}`}>
                  {pos}
                </td>
                <td className="py-3.5 pr-2">
                  <Link href={`/teams/${r.team_id}`} className="flex items-center gap-2.5 hover:underline">
                    <TeamBadge name={r.name} logo={r.logo_url} size={compact ? "sm" : "md"} />
                    <span className="truncate font-semibold uppercase tracking-wide">{r.name}</span>
                  </Link>
                </td>
                <td className={num}>{r.played}</td>
                {!compact && <td className={num}>{r.won}</td>}
                {!compact && <td className={num}>{r.drawn}</td>}
                {!compact && <td className={num}>{r.lost}</td>}
                {!compact && <td className={`${num} hidden sm:table-cell`}>{r.goals_for}</td>}
                {!compact && <td className={`${num} hidden sm:table-cell`}>{r.goals_against}</td>}
                <td className={`${num} font-semibold`}>{r.goal_diff > 0 ? `+${r.goal_diff}` : r.goal_diff}</td>
                <td className={`${num} font-display text-lg font-bold`}>{r.points}</td>
                {extra && (
                  <td className="px-3 py-3.5">
                    <span className="flex justify-center gap-1">
                      {form.length ? (
                        form.map((f, i) => (
                          <span
                            key={i}
                            title={RESULT_LABEL[f]}
                            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-paper ${RESULT_STYLE[f]}`}
                          >
                            {f}
                          </span>
                        ))
                      ) : (
                        <span className="text-muted">-</span>
                      )}
                    </span>
                  </td>
                )}
                {extra && !compact && (
                  <td className="px-3 py-3.5 pr-4">
                    <span className="flex justify-center">
                      {next ? (
                        <Link href={`/matches/${next.matchId}`} title={`Next: ${next.name}`} aria-label={`Next match: ${next.name}`}>
                          <TeamBadge name={next.name} logo={next.logo} size="md" />
                        </Link>
                      ) : (
                        <span className="text-muted">-</span>
                      )}
                    </span>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
