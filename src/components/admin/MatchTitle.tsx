import { TeamBadge } from "@/components/TeamBadge";
import type { MatchView } from "@/lib/types";

/** "Home v Away" (or the score once the match has started) with each team's logo beside its name. */
export function MatchTitle({ m, size = "sm" }: { m: MatchView; size?: "sm" | "md" }) {
  const notStarted = m.status === "scheduled" || m.status === "delayed";
  return (
    <span className="flex min-w-0 items-center gap-2">
      <TeamBadge name={m.home_name} logo={m.home_logo} size={size} />
      <span className="truncate">{m.home_name}</span>
      <span className="shrink-0 font-display tabular">{notStarted ? "v" : `${m.home_score}–${m.away_score}`}</span>
      <TeamBadge name={m.away_name} logo={m.away_logo} size={size} />
      <span className="truncate">{m.away_name}</span>
    </span>
  );
}
