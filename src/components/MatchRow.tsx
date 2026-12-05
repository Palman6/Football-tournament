import Link from "next/link";
import { CategoryBadge } from "./CategoryBadge";
import { TeamBadge } from "./TeamBadge";
import { LiveMinute } from "./LiveMinute";
import { fmtDay, fmtKickoff, fmtTime, legLabel, matchLength, STAGE_LABEL } from "@/lib/format";
import { isLive, statusLabel, winnerSide } from "@/lib/match";
import type { MatchEventView, MatchView } from "@/lib/types";

export type EventsByMatch = Record<string, MatchEventView[]>;

function EventLine({ e, side }: { e: MatchEventView; side: "home" | "away" }) {
  const name = e.player_name ?? "Unknown player";
  const suffix = e.type === "penalty_goal" ? " (pen.)" : e.type === "own_goal" ? " (o.g.)" : "";
  const minute = e.minute != null ? <span className="tabular text-xs font-semibold text-pitch dark:text-saffron">{e.minute}&apos;</span> : null;
  const isGoal = e.type === "goal" || e.type === "penalty_goal" || e.type === "own_goal";
  const card =
    e.type === "yellow" || e.type === "red" ? (
      <span
        aria-label={e.type === "yellow" ? "Yellow card" : "Red card"}
        className={`inline-block h-3.5 w-2.5 shrink-0 rounded-[2px] ${e.type === "yellow" ? "bg-saffron" : "bg-card-red"}`}
      />
    ) : null;
  return (
    <li>
      <span className={`flex items-center gap-1.5 ${side === "away" ? "justify-end" : ""}`}>
        {side === "away" && minute}
        {card}
        <span className={`min-w-0 truncate ${isGoal ? "font-medium" : "text-muted"}`}>{name}{suffix}</span>
        {side === "home" && minute}
      </span>
      {e.assist_name && <span className="block truncate text-xs text-muted">{e.assist_name} (assist)</span>}
    </li>
  );
}

export function MatchRow({
  m,
  showCategory = true,
  events,
  href = `/matches/${m.id}`,
  footer,
}: {
  m: MatchView;
  showCategory?: boolean;
  events?: MatchEventView[];
  /** Where the card leads. The admin points it at the match's live control. null: the card is not a link (its footer holds the buttons). */
  href?: string | null;
  /** Shown along the bottom of the card, under the teams. */
  footer?: React.ReactNode;
}) {
  const live = isLive(m.status);
  const started = live || m.status === "finished";
  const winner = winnerSide(m);
  const moved = m.original_kickoff_at && m.original_kickoff_at !== m.planned_kickoff_at;
  const stageName = m.stage === "group" ? (m.group_code ? `Group ${m.group_code}` : null) : STAGE_LABEL[m.stage];
  const stage = [stageName, legLabel(m)].filter(Boolean).join(", ") || null;

  // An own goal is recorded against the scorer's team, but shown on the side it counted for.
  const sideOf = (e: MatchEventView) => {
    const home = e.team_entry_id === m.home_entry_id;
    return e.type === "own_goal" ? (home ? "away" : "home") : home ? "home" : "away";
  };
  const shown = started ? (events ?? []) : [];
  const homeEvents = shown.filter((e) => sideOf(e) === "home");
  const awayEvents = shown.filter((e) => sideOf(e) === "away");

  const team = (side: "home" | "away") => {
    const name = side === "home" ? m.home_name : m.away_name;
    const logo = side === "home" ? m.home_logo : m.away_logo;
    const hasTeam = side === "home" ? m.home_entry_id : m.away_entry_id;
    const lost = winner && winner !== side;
    return (
      <div className="flex min-w-0 flex-col items-center gap-2 text-center">
        <TeamBadge name={name} logo={logo} size="lg" />
        <span
          className={`w-full break-words text-sm font-medium uppercase leading-tight tracking-wide sm:text-base ${
            hasTeam ? "" : "italic text-muted"
          } ${lost ? "text-muted" : ""}`}
        >
          {name}
        </span>
      </div>
    );
  };

  const score = (side: "home" | "away") => {
    const value = side === "home" ? m.home_score : m.away_score;
    const won = winner === side;
    const lost = winner && winner !== side;
    return <span className={won ? "text-pitch dark:text-saffron" : lost ? "text-muted" : ""}>{value}</span>;
  };

  const pill = "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold";
  const status = live ? (
    <span className={`${pill} bg-saffron text-saffron-ink`}>
      <span className="live-dot h-1.5 w-1.5 rounded-full bg-saffron-ink" aria-hidden />
      <LiveMinute {...m} />
    </span>
  ) : m.status === "finished" ? (
    <span className={`${pill} bg-win/15 text-win`}>Full-time</span>
  ) : m.status === "delayed" || m.status === "postponed" ? (
    <span className={`${pill} bg-loss/15 text-loss`}>{statusLabel(m)}</span>
  ) : (
    <span className={`${pill} bg-pitch/10 text-pitch dark:bg-saffron/15 dark:text-saffron`}>Upcoming</span>
  );

  const box = `block overflow-hidden rounded-xl border bg-surface shadow-sm ${live ? "border-saffron ring-1 ring-saffron" : "border-line"}`;
  const body = (
    <>
      <div
        className="flex items-center justify-between gap-3 px-4 py-2 sm:px-6"
        style={{ background: `color-mix(in oklab, ${m.badge_color} 12%, var(--surface))`, borderTop: `3px solid ${m.badge_color}` }}
      >
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 text-xs">
          {showCategory && <CategoryBadge name={m.category_short ?? m.category_name} color={m.badge_color} />}
          {stage && <span className="font-medium text-muted">{stage}</span>}
          {!showCategory && !stage && <span className="font-medium text-muted">{fmtDay(m.planned_kickoff_at)}</span>}
        </span>
        {status}
      </div>

      <div className="px-4 py-5 sm:px-6">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-6">
          {team("home")}

          <div className="flex min-w-24 flex-col items-center gap-1.5 text-center">
            {started ? (
              <>
                <span className="flex items-center gap-3 font-display text-5xl font-bold leading-none tabular">
                  {score("home")}
                  <span className="text-2xl font-normal text-muted" aria-hidden>-</span>
                  {score("away")}
                </span>
                {m.home_penalties != null && m.away_penalties != null && (
                  <span className="text-xs text-muted">Penalties {m.home_penalties}-{m.away_penalties}</span>
                )}
                <span className="text-xs text-muted">{fmtKickoff(m.planned_kickoff_at)}</span>
                <span className="text-xs text-muted">{matchLength(m)}</span>
              </>
            ) : (
              <>
                <span className="whitespace-nowrap rounded-lg bg-pitch px-3 py-1.5 font-display text-3xl font-bold leading-none text-pitch-ink tabular">
                  {fmtTime(m.planned_kickoff_at)}
                </span>
                <span className="text-xs font-semibold tracking-widest text-muted">VS</span>
                <span className="text-xs text-muted">{fmtDay(m.planned_kickoff_at)} · {matchLength(m)}</span>
                {moved && m.status === "scheduled" && (
                  <span className="text-xs text-muted">
                    Moved from <span className="line-through">{fmtTime(m.original_kickoff_at!)}</span>
                  </span>
                )}
              </>
            )}
          </div>

          {team("away")}
        </div>

        {shown.length > 0 && (
          <div className="mt-5 grid grid-cols-2 gap-4 rounded-lg bg-paper px-3 py-3 text-sm sm:px-4">
            <ul className="min-w-0 space-y-1">
              {homeEvents.map((e) => <EventLine key={e.id} e={e} side="home" />)}
            </ul>
            <ul className="min-w-0 space-y-1 border-l border-line pl-4 text-right">
              {awayEvents.map((e) => <EventLine key={e.id} e={e} side="away" />)}
            </ul>
          </div>
        )}

        {footer && <div className="mt-5">{footer}</div>}
      </div>
    </>
  );
  return href ? (
    <Link href={href} className={`${box} transition-shadow hover:shadow-md`}>{body}</Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

export function MatchList({
  matches,
  showCategory = true,
  events,
}: {
  matches: MatchView[];
  showCategory?: boolean;
  events?: EventsByMatch;
}) {
  return (
    <div className="space-y-3">
      {matches.map((m) => (
        <MatchRow key={m.id} m={m} showCategory={showCategory} events={events?.[m.id]} />
      ))}
    </div>
  );
}
