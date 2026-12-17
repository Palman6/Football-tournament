import Link from "next/link";
import { TeamBadge } from "./TeamBadge";
import { LiveMinute } from "./LiveMinute";
import { fmtKickoff } from "@/lib/format";
import { isLive, winnerSide } from "@/lib/match";
import type { MatchView } from "@/lib/types";

const ROUND_TITLE: Record<string, string> = {
  round_of_16: "Round of 16",
  quarter_final: "Quarter-finals",
  semi_final: "Semi-finals",
  final: "Final",
};
const ROUND_ORDER = ["round_of_16", "quarter_final", "semi_final", "final"];

/**
 * The knockout rounds as columns, first round on the left and the final on the right.
 * `linked` is true when the order was read from the matches themselves ("W:SF1" in the final names the
 * semi-final that feeds it): only then is each pair known to sit next to each other, so only then are
 * the connecting lines drawn. A place in a column is empty (null) where a team skipped that round: in a
 * 5-team knockout only one quarter-final is played, and it must still sit level with the semi-final it feeds.
 */
function buildRounds(matches: MatchView[]): { rounds: (MatchView | null)[][]; linked: boolean } {
  const byCode = new Map(matches.filter((m) => m.code).map((m) => [m.code!.trim().toUpperCase(), m]));
  const feeder = (placeholder: string | null) => {
    const code = /^W:(.+)$/i.exec(placeholder?.trim() ?? "")?.[1];
    return (code && byCode.get(code.toUpperCase())) || null;
  };
  const finals = matches.filter((m) => m.stage === "final");
  if (finals.length === 1) {
    const rounds: (MatchView | null)[][] = [finals];
    for (;;) {
      const before = rounds[0]!.flatMap((m) => (m ? [feeder(m.home_placeholder), feeder(m.away_placeholder)] : [null, null]));
      const found = before.filter((m) => m);
      if (!found.length || new Set(found).size !== found.length) break;
      rounds.unshift(before);
    }
    if (rounds.flat().filter((m) => m).length === matches.length) return { rounds, linked: true };
  }
  // A bracket typed in by hand without match codes: show each round in the order it was given.
  return {
    rounds: ROUND_ORDER.map((s) => matches.filter((m) => m.stage === s)).filter((r) => r.length),
    linked: false,
  };
}

/** A place still waiting for its team, in words: "W:SF1" -> "Winner SF1", "A1" -> "1st, Group A", "P2" -> "2nd overall". */
function waitingFor(placeholder: string) {
  const p = placeholder.trim();
  const nth = (n: string) => `${n}${n.endsWith("1") && n !== "11" ? "st" : n.endsWith("2") && n !== "12" ? "nd" : n.endsWith("3") && n !== "13" ? "rd" : "th"}`;
  const feed = /^([WL]):(.+)$/i.exec(p);
  if (feed) return `${feed[1]!.toUpperCase() === "W" ? "Winner" : "Loser"} ${feed[2]}`;
  const overall = /^P(\d+)$/i.exec(p);
  if (overall) return `${nth(overall[1]!)} overall`;
  const group = /^([A-Z]+)(\d+)$/i.exec(p);
  if (group) return `${nth(group[2]!)}, Group ${group[1]!.toUpperCase()}`;
  return p;
}

/** One match as a small two-row box: a team per row with its score, the date and state above. */
function BracketMatch({ m, href }: { m: MatchView; href: string }) {
  const live = isLive(m.status);
  const started = live || m.status === "finished";
  const winner = winnerSide(m);
  const pens = m.home_penalties != null && m.away_penalties != null;
  const row = (side: "home" | "away") => {
    const known = side === "home" ? m.home_entry_id : m.away_entry_id;
    const name = known ? (side === "home" ? m.home_name : m.away_name) : waitingFor(side === "home" ? m.home_name : m.away_name);
    const lost = winner && winner !== side;
    return (
      <span className="flex items-center gap-2 px-2.5 py-2">
        <TeamBadge name={name} logo={side === "home" ? m.home_logo : m.away_logo} size="sm" />
        {/* The name wraps instead of being cut short, so it can always be read in full. */}
        <span className={`min-w-0 flex-1 break-words text-sm leading-tight ${known ? "font-medium" : "italic text-muted"} ${winner === side ? "font-semibold" : ""} ${lost ? "text-muted" : ""}`}>
          {name}
        </span>
        {started && (
          <span className={`font-display text-lg font-bold leading-none tabular ${winner === side ? "text-pitch dark:text-saffron" : lost ? "text-muted" : ""}`}>
            {side === "home" ? m.home_score : m.away_score}
            {pens && <span className="ml-1 text-xs font-medium text-muted">({side === "home" ? m.home_penalties : m.away_penalties})</span>}
          </span>
        )}
      </span>
    );
  };
  return (
    <Link href={href} className={`block w-40 overflow-hidden sm:w-48 rounded-lg border bg-surface shadow-sm transition-shadow hover:shadow-md ${live ? "border-saffron ring-1 ring-saffron" : "border-line"}`}>
      <span className="flex items-center justify-between gap-2 border-b border-line bg-paper px-2.5 py-1 text-[11px] text-muted">
        <span className="truncate">{fmtKickoff(m.planned_kickoff_at)}</span>
        {live ? (
          <span className="shrink-0 rounded-full bg-saffron px-1.5 font-semibold text-saffron-ink"><LiveMinute {...m} /></span>
        ) : m.status === "finished" ? (
          <span className="shrink-0 font-semibold text-win">{pens ? "FT, pens" : "FT"}</span>
        ) : m.status === "postponed" || m.status === "delayed" ? (
          <span className="shrink-0 font-semibold text-loss">{m.status === "postponed" ? "Postponed" : "Delayed"}</span>
        ) : null}
      </span>
      <span className="block divide-y divide-line">{row("home")}{row("away")}</span>
    </Link>
  );
}

/** The box after the final: the tournament winner once the final is decided, an empty place until then. */
function Champion({ final }: { final: MatchView }) {
  const side = winnerSide(final);
  if (!side) {
    return (
      <div className="w-40 rounded-lg border border-dashed border-line px-2.5 py-3 text-sm italic text-muted sm:w-48">
        Winner of the final
      </div>
    );
  }
  const name = side === "home" ? final.home_name : final.away_name;
  return (
    <div className="w-40 overflow-hidden rounded-lg border border-saffron bg-surface shadow-sm ring-1 ring-saffron sm:w-48">
      <div className="bg-saffron px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-saffron-ink">Champions</div>
      <div className="flex items-center gap-2 px-2.5 py-3">
        <TeamBadge name={name} logo={side === "home" ? final.home_logo : final.away_logo} size="sm" />
        <span className="min-w-0 flex-1 break-words font-display text-lg font-bold leading-tight">{name}</span>
      </div>
    </div>
  );
}

// Lines joining a pair of matches to the match their winners play in. Each match sits in an equal slice of
// its column, so a pair's shared edge is level with the middle of the next round's match.
const LINE = "after:absolute after:w-3 after:border-muted/60 before:absolute before:border-muted/60";
const OUT_TOP = "after:right-3 after:top-1/2 after:h-1/2 after:border-r after:border-t after:rounded-tr-md";
const OUT_BOTTOM = "after:right-3 after:bottom-1/2 after:h-1/2 after:border-r after:border-b after:rounded-br-md";
const IN = "before:-left-3 before:top-1/2 before:w-3 before:border-t";

/**
 * A category's knockout matches drawn as a bracket. On a phone it scrolls sideways inside its own box.
 * A third-place match is not part of the tree, so it is left out: it is listed under Matches like any other.
 */
export function Bracket({ matches, matchHref }: { matches: MatchView[]; matchHref: (m: MatchView) => string }) {
  const { rounds, linked } = buildRounds(matches.filter((m) => m.stage !== "third_place"));
  // The winner gets a column of its own after the final, when there is exactly one final to take it from.
  const lastRound = rounds[rounds.length - 1];
  const final = lastRound?.length === 1 && lastRound[0]!.stage === "final" ? lastRound[0]! : null;
  return (
    <div className="space-y-6">
      {rounds.length > 0 && (
        <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          <div className="flex w-max">
            {rounds.map((round, r) => (
              <div key={r} className="flex flex-col">
                <h3 className="mb-2 w-40 text-sm font-medium text-muted sm:w-48">{ROUND_TITLE[round.find((m) => m)!.stage]}</h3>
                {/* Equal rows: every place in a column is as tall as the others, so a pair's shared edge is level with the next round's match. */}
                <ol className="grid flex-1 auto-rows-fr">
                  {round.map((m, i) => {
                    const last = r === rounds.length - 1;
                    // An empty place keeps its share of the column, so the matches around it stay level with the next round.
                    if (!m) return <li key={`empty-${i}`} aria-hidden className={last && !final ? "" : "pr-6"}><span className="block w-40 sm:w-48" /></li>;
                    // The line in from the left is only drawn when an earlier match feeds this one.
                    const fed = r > 0 && (rounds[r - 1]![2 * i] || rounds[r - 1]![2 * i + 1]);
                    const lines = linked
                      ? `${LINE} ${last ? "" : i % 2 === 0 ? OUT_TOP : OUT_BOTTOM} ${fed ? IN : ""}`
                      : "";
                    return (
                      <li key={m.id} className={`relative flex items-center py-2 ${last && !final ? "" : "pr-6"} ${lines}`}>
                        <BracketMatch m={m} href={matchHref(m)} />
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
            {final && (
              <div className="flex flex-col">
                <h3 className="mb-2 w-40 text-sm font-medium text-muted sm:w-48">Winner</h3>
                <div className="relative flex flex-1 items-center py-2 before:absolute before:-left-6 before:top-1/2 before:w-6 before:border-t before:border-muted/60">
                  <Champion final={final} />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
