"use client";

import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { METRICS, PAGE_SIZE, type Metric } from "@/lib/stats";
import type { PlayerStatRow } from "@/lib/types";
import { TeamBadge } from "./TeamBadge";
import { Pager } from "./Pager";

type Item = { key: string; href: string | null; name: string; sub: string; badge: string; logo: string | null; value: number; unit: string };

function RankedList({ items, first, busy }: { items: Item[]; first: number; busy?: boolean }) {
  return (
    <ol aria-busy={busy} className={`divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-sm ${busy ? "opacity-60" : ""}`}>
      {items.map((r, i) => (
        <li key={r.key} className="flex items-center gap-3 px-4 py-2.5">
          <span className={`w-6 font-display text-lg font-semibold tabular ${first + i === 1 ? "text-ink" : "text-muted"}`}>{first + i}</span>
          <TeamBadge name={r.badge} logo={r.logo} size="sm" />
          <div className="min-w-0 flex-1">
            {r.href
              ? <Link href={r.href} className="block truncate font-medium hover:underline">{r.name}</Link>
              : <span className="block truncate font-medium">{r.name}</span>}
            <span className="block truncate text-xs text-muted">{r.sub}</span>
          </div>
          <span className="text-right">
            <span className="font-display text-2xl font-bold tabular">{r.value}</span>
            <span className="sr-only"> {r.unit}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * A ranking of players, ten at a time. The first ten arrive with the page; each further ten is fetched
 * only when asked for, and kept, so going back is instant.
 */
export function PlayerLeaderboard({ metric, categoryId, initial, total, emptyText }: {
  metric: Metric; categoryId: string; initial: PlayerStatRow[]; total: number; emptyText: string;
}) {
  const [pages, setPages] = useState<Record<number, PlayerStatRow[]>>({ 0: initial });
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const cfg = METRICS[metric];

  async function go(p: number) {
    setFailed(false);
    if (!pages[p]) {
      setBusy(true);
      let q = createClient().from(cfg.view).select("*").eq("category_id", categoryId).gt(metric, 0).order(metric, { ascending: false });
      cfg.ties.forEach((c) => { q = q.order(c); });
      const { data, error } = await q.range(p * PAGE_SIZE, p * PAGE_SIZE + PAGE_SIZE - 1);
      setBusy(false);
      if (error) return setFailed(true);
      setPages((prev) => ({ ...prev, [p]: (data as PlayerStatRow[]) ?? [] }));
    }
    setPage(p);
  }

  if (!initial.length) return <p className="text-sm text-muted">{emptyText}</p>;
  const items = (pages[page] ?? []).map((r): Item => ({
    key: `${r.player_id}-${r.team_entry_id}`,
    href: `/players/${r.player_id}`,
    name: r.full_name,
    sub: r.team_name + (metric === "goals" && r.penalties ? `, ${r.penalties} pen.` : ""),
    badge: r.team_name,
    logo: r.logo_url,
    value: r[metric] ?? 0,
    unit: cfg.unit,
  }));
  return (
    <>
      <RankedList items={items} first={page * PAGE_SIZE + 1} busy={busy} />
      {failed && <p role="alert" className="mt-2 text-sm text-card-red">Could not load more. Check your connection and try again.</p>}
      <Pager page={page} total={total} busy={busy} onPage={go} />
    </>
  );
}

export type TeamStat = { entry_id: string; team_id: string | null; name: string; logo: string | null; played: number; value: number };

/** A ranking of teams, ten at a time. There are only ever a handful of teams, so all of them arrive with the page. */
export function TeamLeaderboard({ rows, categoryId, unit, emptyText }: { rows: TeamStat[]; categoryId: string; unit: string; emptyText: string }) {
  const [page, setPage] = useState(0);
  if (!rows.length) return <p className="text-sm text-muted">{emptyText}</p>;
  const items = rows.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE).map((r): Item => ({
    key: r.entry_id,
    href: r.team_id ? `/teams/${r.team_id}?cat=${categoryId}` : null,
    name: r.name,
    sub: `${r.played} played`,
    badge: r.name,
    logo: r.logo,
    value: r.value,
    unit,
  }));
  return (
    <>
      <RankedList items={items} first={page * PAGE_SIZE + 1} />
      <Pager page={page} total={rows.length} onPage={setPage} />
    </>
  );
}
