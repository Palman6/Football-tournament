"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { selectedEdition } from "@/lib/edition";
import { fmtMatchDay, fmtTime, localDay, STAGE_LABEL } from "@/lib/format";
import type { Category, MatchView } from "@/lib/types";

type Gap = { entry_id: string; team_name: string; match_id: string; next_match_id: string; gap_minutes: number; matches_between: number };

const STATUS_STYLE: Record<string, string> = {
  live: "bg-saffron text-saffron-ink",
  half_time: "bg-saffron text-saffron-ink",
  finished: "bg-line text-muted",
  delayed: "border border-loss text-loss",
  postponed: "border border-loss text-loss",
  scheduled: "text-muted",
};
const STATUS_TEXT: Record<string, string> = {
  live: "Live", half_time: "Half-time", finished: "FT", delayed: "Delayed", postponed: "Postponed", scheduled: "Scheduled",
};

export function ScheduleManager() {
  const supabase = createClient();
  const [matches, setMatches] = useState<MatchView[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [day, setDay] = useState<string | null>(null);
  const [shiftFrom, setShiftFrom] = useState<string | null>(null);
  const [shiftMins, setShiftMins] = useState("10");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [noEdition, setNoEdition] = useState(false);

  const load = useCallback(async () => {
    const ed = await selectedEdition(supabase);
    if (!ed) return setNoEdition(true);
    const edId = ed.id;
    const [m, c, g] = await Promise.all([
      supabase.from("v_matches").select("*").eq("edition_id", edId).order("planned_kickoff_at"),
      supabase.from("categories").select("*").eq("edition_id", edId).order("sort_order"),
      supabase.from("v_team_schedule_gaps").select("*").lte("matches_between", 0),
    ]);
    setMatches((m.data as MatchView[]) ?? []);
    setCategories((c.data as Category[]) ?? []);
    setGaps((g.data as Gap[]) ?? []);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  const days = useMemo(() => [...new Set(matches.map((m) => m.match_day))], [matches]);
  const activeDay = day ?? (days.includes(localDay()) ? localDay() : days[0]);
  const dayMatches = matches.filter((m) => m.match_day === activeDay);
  const backToBack = (id: string) => gaps.filter((g) => g.next_match_id === id).map((g) => g.team_name);

  async function shift() {
    if (!shiftFrom) return;
    const mins = Number(shiftMins);
    if (!mins) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("shift_schedule", { p_from_match: shiftFrom, p_minutes: mins });
    setBusy(false);
    setShiftFrom(null);
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: `Moved ${data} matches by ${mins} minutes.` });
    load();
  }

  async function resolve(cat: Category) {
    setBusy(true);
    const { data, error } = await supabase.rpc("resolve_placeholders", { p_category: cat.id });
    setBusy(false);
    setMessage(error ? { ok: false, text: error.message }
      : data ? { ok: true, text: `${cat.name}: filled ${data} knockout ${data === 1 ? "place" : "places"}.` }
      : { ok: true, text: `${cat.name}: nothing to fill yet. Groups must finish (or earlier knockouts be decided) first.` });
    load();
  }

  if (noEdition) {
    return <p>No current edition. Create one under <Link href="/admin/editions" className="underline">Editions</Link> and tick &ldquo;Show this edition on the public site&rdquo;.</p>;
  }

  const knockoutCats = categories.filter((c) => matches.some((m) => m.category_id === c.id && m.stage !== "group"));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl font-bold">Schedule</h1>
        </div>
        <Link href="/admin/matches" className="btn btn-ghost">Add or edit matches</Link>
      </div>

      {message && (
        <p role="status" className={`rounded-lg border px-4 py-3 text-sm ${message.ok ? "border-win text-win" : "border-card-red text-card-red"}`}>
          {message.text}
        </p>
      )}

      {knockoutCats.length > 0 && (
        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Knockout bracket</h2>
          <p className="mb-3 text-sm text-muted">After the last group match, or after a knockout match ends, fill in the teams for the next round.</p>
          <div className="flex flex-wrap gap-2">
            {knockoutCats.map((c) => (
              <button key={c.id} className="btn btn-ghost" disabled={busy} onClick={() => resolve(c)}>
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c.badge_color }} aria-hidden />
                Update {c.name} bracket
              </button>
            ))}
          </div>
        </section>
      )}

      {days.length > 0 ? (
        <nav aria-label="Day" className="scroll-strip">
          <ul className="flex gap-2">
            {days.map((d, i) => (
              <li key={d}>
                <button onClick={() => setDay(d)} aria-pressed={d === activeDay}
                  className={`whitespace-nowrap rounded-lg border px-3.5 py-2 text-sm ${d === activeDay ? "border-ink bg-ink text-paper" : "border-line bg-surface"}`}>
                  <span className="font-semibold">Day {i + 1}</span> <span className="opacity-75">{fmtMatchDay(d)}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      ) : (
        <p className="text-muted">No matches yet. <Link href="/admin/matches" className="underline">Add the first match</Link>.</p>
      )}

      <ol className="divide-y divide-line rounded-lg border border-line bg-surface">
        {dayMatches.map((m, i) => {
          const warn = backToBack(m.id);
          const moved = m.original_kickoff_at && m.original_kickoff_at !== m.planned_kickoff_at;
          const canShift = m.status === "scheduled" || m.status === "delayed";
          return (
            <li key={m.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="w-6 text-sm tabular text-muted">{i + 1}</span>
                <span className="w-24 shrink-0 whitespace-nowrap">
                  <span className="block font-display text-xl font-semibold tabular">{fmtTime(m.planned_kickoff_at)}</span>
                  {moved && <span className="block text-xs text-muted line-through">{fmtTime(m.original_kickoff_at!)}</span>}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {m.home_name} <span className="font-display tabular">{m.status === "scheduled" || m.status === "delayed" ? "v" : `${m.home_score}–${m.away_score}`}</span> {m.away_name}
                  </span>
                  <span className="flex items-center gap-2 text-xs text-muted">
                    <span className="h-2 w-2 rounded-sm" style={{ background: m.badge_color }} aria-hidden />
                    {m.category_short ?? m.category_name}, {m.stage === "group" ? (m.group_name ?? "Group") : (m.code ? `${m.code}, ` : "") + STAGE_LABEL[m.stage]}
                  </span>
                </span>
                <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[m.status]}`}>{STATUS_TEXT[m.status]}</span>
                <span className="flex gap-2">
                  {canShift && (
                    <button className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => { setShiftFrom(m.id); setMessage(null); }}>Push back</button>
                  )}
                  <Link href={`/admin/live/${m.id}`} className="btn btn-primary px-3 py-1.5 text-sm">Live control</Link>
                </span>
              </div>
              {warn.length > 0 && (
                <p className="mt-2 text-xs font-medium text-loss">
                  Back-to-back for {warn.join(" and ")}: no rest since their previous match.
                </p>
              )}
              {shiftFrom === m.id && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-paper p-3 text-sm">
                  <span>Move this and every later unstarted match today by</span>
                  <input type="number" className="field w-20" value={shiftMins} onChange={(e) => setShiftMins(e.target.value)} aria-label="Minutes" />
                  <span>minutes</span>
                  <button className="btn btn-accent" disabled={busy} onClick={shift}>Move matches</button>
                  <button className="btn btn-ghost" onClick={() => setShiftFrom(null)}>Cancel</button>
                  <span className="w-full text-xs text-muted">Use a negative number to bring matches forward.</span>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
