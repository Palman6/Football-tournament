"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Listens for score and status changes and re-renders the page with fresh data.
 * Pass matchId to only listen to one match; otherwise listens to all matches.
 */
export function LiveRefresher({ matchId }: { matchId?: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 400);
    };
    const channel = supabase
      .channel(`live-${matchId ?? "all"}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "matches", ...(matchId ? { filter: `id=eq.${matchId}` } : {}) },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "match_events", ...(matchId ? { filter: `match_id=eq.${matchId}` } : {}) },
        refresh,
      )
      .subscribe();

    // Phones drop connections when the screen locks; catch up when the page is visible again.
    const onVisible = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(channel);
    };
  }, [matchId, router]);

  return null;
}
