"use client";

import { useEffect, useState } from "react";
import { minuteLabel } from "@/lib/match";
import type { MatchView } from "@/lib/types";

type Props = Pick<MatchView, "status" | "actual_kickoff_at" | "second_half_started_at" | "half_length_minutes">;

/** Ticking match clock. Renders nothing until mounted, to avoid server/client time mismatch. */
export function LiveMinute(props: Props) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  if (props.status === "half_time") return <>Half-time</>;
  if (now === null) return <>Live</>;
  return <>{minuteLabel(props, now) ?? "Live"}</>;
}
