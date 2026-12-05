import type { MatchView } from "./types";

type ClockFields = Pick<
  MatchView,
  "status" | "actual_kickoff_at" | "second_half_started_at" | "half_length_minutes"
>;

/** Current match minute, e.g. 7 or 23. null when the clock isn't running. */
export function matchMinute(m: ClockFields, now = Date.now()): number | null {
  if (m.status !== "live") return null;
  if (m.second_half_started_at) {
    const elapsed = Math.floor((now - new Date(m.second_half_started_at).getTime()) / 60000);
    return m.half_length_minutes + Math.max(0, elapsed) + 1;
  }
  if (m.actual_kickoff_at) {
    const elapsed = Math.floor((now - new Date(m.actual_kickoff_at).getTime()) / 60000);
    return Math.max(0, elapsed) + 1;
  }
  return null;
}

/** "23'" or "20+2'" when a half runs over its length. */
export function minuteLabel(m: ClockFields, now = Date.now()) {
  const min = matchMinute(m, now);
  if (min === null) return null;
  const half = m.half_length_minutes;
  if (!m.second_half_started_at && min > half) return `${half}+${min - half}'`;
  if (m.second_half_started_at && min > half * 2) return `${half * 2}+${min - half * 2}'`;
  return `${min}'`;
}

export const isLive = (s: MatchView["status"]) => s === "live" || s === "half_time";

export function statusLabel(m: Pick<MatchView, "status">) {
  switch (m.status) {
    case "half_time": return "Half-time";
    case "finished": return "Full-time";
    case "delayed": return "Delayed";
    case "postponed": return "Postponed";
    case "live": return "Live";
    default: return "";
  }
}

/** Winner side of a finished match, considering penalties. */
export function winnerSide(m: MatchView): "home" | "away" | null {
  if (m.status !== "finished") return null;
  if (m.home_score !== m.away_score) return m.home_score > m.away_score ? "home" : "away";
  if (m.home_penalties != null && m.away_penalties != null && m.home_penalties !== m.away_penalties) {
    return m.home_penalties > m.away_penalties ? "home" : "away";
  }
  return null;
}

/** Live matches first, then upcoming in kick-off order, then results with the latest first. */
export function upcomingFirst(matches: MatchView[]): MatchView[] {
  const rank = (m: MatchView) => (isLive(m.status) ? 0 : m.status === "finished" ? 3 : m.status === "postponed" ? 2 : 1);
  // A match without a date goes after the dated ones.
  const time = (m: MatchView) => (m.planned_kickoff_at ? new Date(m.planned_kickoff_at).getTime() : Number.MAX_SAFE_INTEGER);
  return [...matches].sort((a, b) => rank(a) - rank(b) || (rank(a) === 3 ? time(b) - time(a) : time(a) - time(b)));
}
