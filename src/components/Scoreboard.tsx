import Link from "next/link";
import { TeamBadge } from "./TeamBadge";
import { LiveMinute } from "./LiveMinute";
import { fmtDay, fmtLongDay, fmtTime, legLabel, STAGE_LABEL } from "@/lib/format";
import { isLive, statusLabel } from "@/lib/match";
import type { MatchView } from "@/lib/types";

/** Chalk pitch markings drawn behind the score. */
function PitchLines() {
  return (
    <svg aria-hidden viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]">
      <g fill="none" stroke="currentColor" strokeWidth="1.5">
        <line x1="200" y1="0" x2="200" y2="200" />
        <circle cx="200" cy="100" r="42" />
        <circle cx="200" cy="100" r="2.5" fill="currentColor" />
        <rect x="-1" y="45" width="52" height="110" />
        <rect x="349" y="45" width="52" height="110" />
        <path d="M51 78 a24 24 0 0 1 0 44" />
        <path d="M349 78 a24 24 0 0 0 0 44" />
      </g>
    </svg>
  );
}

export function Scoreboard({ m, linked = true }: { m: MatchView; linked?: boolean }) {
  const live = isLive(m.status);
  const started = live || m.status === "finished";
  const stage = [m.stage === "group" ? (m.group_name ?? "Group stage") : STAGE_LABEL[m.stage], legLabel(m)].filter(Boolean).join(", ");

  const side = (s: "home" | "away") => {
    const name = s === "home" ? m.home_name : m.away_name;
    const logo = s === "home" ? m.home_logo : m.away_logo;
    const teamId = s === "home" ? m.home_team_id : m.away_team_id;
    const inner = (
      <>
        <TeamBadge name={name} logo={logo} size="lg" />
        <span className="w-full break-words font-display text-lg font-semibold leading-tight sm:text-2xl">{name}</span>
      </>
    );
    return teamId && !linked ? (
      <Link href={`/teams/${teamId}`} className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center hover:underline">{inner}</Link>
    ) : (
      <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">{inner}</div>
    );
  };

  const body = (
    <div className="relative overflow-hidden rounded-xl bg-pitch text-pitch-ink">
      <PitchLines />
      <div className="relative px-4 pb-6 pt-4 sm:px-8">
        {/* On a phone the category uses its short name and the date its short form, so each stays on one line. */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
          <span className="inline-flex min-w-0 items-center gap-2 font-medium">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm ring-1 ring-white/40" style={{ background: m.badge_color }} />
            <span className="whitespace-nowrap sm:hidden">{m.category_short ?? m.category_name}</span>
            <span className="hidden whitespace-nowrap sm:inline">{m.category_name}</span>
            <span className="whitespace-nowrap opacity-60">{stage}</span>
          </span>
          {live ? (
            <span className="inline-flex items-center gap-2 rounded-full bg-saffron px-3 py-1 font-semibold text-saffron-ink">
              <span className="live-dot h-2 w-2 rounded-full bg-saffron-ink" aria-hidden />
              <LiveMinute {...m} />
            </span>
          ) : (
            <span className="whitespace-nowrap opacity-80">
              {statusLabel(m) || (
                <>
                  <span className="sm:hidden">{fmtDay(m.planned_kickoff_at)}</span>
                  <span className="hidden sm:inline">{fmtLongDay(m.planned_kickoff_at)}</span>
                </>
              )}
            </span>
          )}
        </div>

        <div className="mt-5 flex items-start gap-2 sm:gap-6">
          {side("home")}
          <div className="flex min-w-[7.5rem] shrink-0 flex-col items-center pt-2 sm:min-w-[11rem]">
            {started ? (
              <div className="font-display text-6xl font-bold leading-none tabular sm:text-8xl" aria-live="polite">
                {m.home_score}
                <span className="mx-2 opacity-40 sm:mx-3">:</span>
                {m.away_score}
              </div>
            ) : (
              // One line always: "12:00 PM" is sized to fit between the two teams on a phone.
              <div className="whitespace-nowrap pt-3 font-display text-4xl font-bold leading-none tabular sm:pt-0 sm:text-7xl">
                {fmtTime(m.planned_kickoff_at)}
              </div>
            )}
            {m.home_penalties != null && m.away_penalties != null && (
              <div className="mt-2 text-sm opacity-80">Penalties {m.home_penalties}–{m.away_penalties}</div>
            )}
          </div>
          {side("away")}
        </div>
      </div>
    </div>
  );

  return linked ? (
    <Link href={`/matches/${m.id}`} className="block rounded-xl transition-opacity hover:opacity-95">{body}</Link>
  ) : body;
}
