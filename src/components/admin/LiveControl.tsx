"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { matchMinute } from "@/lib/match";
import { fmtLongDay, fmtTime, STAGE_LABEL } from "@/lib/format";
import { useConfirm } from "./ConfirmDialog";
import type { EventType, MatchEventView, MatchView, SquadView } from "@/lib/types";

type Side = "home" | "away";
type Draft = { side: Side; kind: "goal" | "card"; type: EventType; player: string | null; assist: string | null; minute: string };

const EVENT_LABEL: Record<EventType, string> = {
  goal: "Goal", penalty_goal: "Penalty goal", own_goal: "Own goal", yellow: "Yellow card", red: "Red card",
};

function clock(startIso: string | null, now: number) {
  if (!startIso) return "00:00";
  const s = Math.max(0, Math.floor((now - new Date(startIso).getTime()) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function LiveControl({ matchId }: { matchId: string }) {
  const [confirm, confirmDialog] = useConfirm();
  const supabase = createClient();
  const [m, setM] = useState<MatchView | null>(null);
  const [events, setEvents] = useState<MatchEventView[]>([]);
  const [squads, setSquads] = useState<SquadView[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from("v_matches").select("*").eq("id", matchId).maybeSingle();
    if (!data) return setNotFound(true);
    const match = data as MatchView;
    setM(match);
    const entries = [match.home_entry_id, match.away_entry_id].filter(Boolean) as string[];
    const [ev, sq] = await Promise.all([
      supabase.from("v_match_events").select("*").eq("match_id", matchId)
        .order("minute", { ascending: false, nullsFirst: true }).order("created_at", { ascending: false }),
      entries.length ? supabase.from("v_squads").select("*").in("team_entry_id", entries).order("jersey_no") : Promise.resolve({ data: [] }),
    ]);
    setEvents((ev.data as MatchEventView[]) ?? []);
    setSquads((sq.data as SquadView[]) ?? []);
  }, [matchId, supabase]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  // Keep several admins' screens in sync.
  useEffect(() => {
    const ch = supabase.channel(`admin-live-${matchId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "matches", filter: `id=eq.${matchId}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "match_events", filter: `match_id=eq.${matchId}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [matchId, supabase, load]);

  const entryOf = useCallback((side: Side) => (side === "home" ? m?.home_entry_id : m?.away_entry_id) ?? null, [m]);
  const squadOf = useCallback((side: Side) => squads.filter((s) => s.team_entry_id === entryOf(side)), [squads, entryOf]);
  const minuteNow = m ? matchMinute(m, now) : null;

  async function updateMatch(patch: Partial<MatchView>) {
    setBusy(true);
    setError(null);
    const { error } = await supabase.from("matches").update(patch).eq("id", matchId);
    setBusy(false);
    if (error) setError(error.message);
    else load();
  }

  const nowIso = () => new Date().toISOString();
  const statusAction = useMemo(() => {
    if (!m) return null;
    switch (m.status) {
      case "scheduled":
      case "delayed":
      case "postponed":
        return { label: "Kick off", patch: { status: "live", actual_kickoff_at: nowIso(), second_half_started_at: null, finished_at: null } };
      case "live":
        return m.second_half_started_at
          ? { label: "Full-time", patch: { status: "finished", finished_at: nowIso() } }
          : { label: "Half-time", patch: { status: "half_time" } };
      case "half_time":
        return { label: "Start second half", patch: { status: "live", second_half_started_at: nowIso() } };
      default:
        return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m?.status, m?.second_half_started_at]);

  function openDraft(side: Side, kind: Draft["kind"]) {
    setError(null);
    setDraft({ side, kind, type: kind === "goal" ? "goal" : "yellow", player: null, assist: null, minute: minuteNow ? String(minuteNow) : "" });
  }

  async function saveDraft() {
    if (!draft || !m) return;
    // An own goal is scored by a player of the other team, and recorded against that team.
    const scorerSide: Side = draft.type === "own_goal" ? (draft.side === "home" ? "away" : "home") : draft.side;
    const entry = entryOf(scorerSide);
    if (!entry) return setError("This match has no team on that side yet.");
    setBusy(true);
    const { error } = await supabase.from("match_events").insert({
      match_id: matchId,
      team_entry_id: entry,
      player_id: draft.player,
      assist_player_id: draft.type === "goal" ? draft.assist : null,
      type: draft.type,
      minute: draft.minute ? Number(draft.minute) : null,
    });
    setBusy(false);
    if (error) return setError(error.message);
    setDraft(null);
    load();
  }

  async function deleteEvent(e: MatchEventView) {
    const what = `${EVENT_LABEL[e.type].toLowerCase()}${e.player_name ? ` by ${e.player_name}` : ""}`;
    if (!(await confirm({ title: `Remove ${what}?`, confirmLabel: "Remove", danger: true }))) return;
    const { error } = await supabase.from("match_events").delete().eq("id", e.id);
    if (error) setError(error.message);
    else load();
  }

  if (notFound) return <p>Match not found. <Link href="/admin/schedule" className="underline">Back to the schedule</Link></p>;
  if (!m) return <p className="text-muted">Loading match…</p>;

  const ready = m.home_entry_id && m.away_entry_id;
  const live = m.status === "live" || m.status === "half_time";
  const periodStart = m.second_half_started_at ?? m.actual_kickoff_at;
  const isKnockout = m.stage !== "group";
  const scorerSide: Side | null = draft ? (draft.type === "own_goal" ? (draft.side === "home" ? "away" : "home") : draft.side) : null;
  const pickList = scorerSide ? squadOf(scorerSide) : [];

  return (
    <div className="mx-auto max-w-xl space-y-5">
      {confirmDialog}
      <div className="flex items-center justify-between gap-3 text-sm">
        <Link href="/admin/schedule" className="text-muted hover:text-ink">Schedule</Link>
        <Link href={`/matches/${m.id}`} target="_blank" className="text-muted hover:text-ink">Public page</Link>
      </div>

      <section className="overflow-hidden rounded-xl bg-pitch text-pitch-ink">
        <div className="flex items-center justify-between px-4 pt-3 text-sm">
          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: m.badge_color }} aria-hidden />
            {m.category_name}, {m.stage === "group" ? (m.group_name ?? "Group stage") : STAGE_LABEL[m.stage]}
          </span>
          <span className="opacity-80">{fmtTime(m.planned_kickoff_at)}</span>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-4">
          <div className="text-center font-display text-xl font-semibold leading-tight">{m.home_name}</div>
          <div className="font-display text-6xl font-bold tabular">{m.home_score}<span className="mx-2 opacity-40">:</span>{m.away_score}</div>
          <div className="text-center font-display text-xl font-semibold leading-tight">{m.away_name}</div>
        </div>
        <div className="flex items-center justify-center gap-3 border-t border-white/10 py-2.5 text-sm">
          {m.status === "live" ? (
            <>
              <span className="live-dot h-2 w-2 rounded-full bg-saffron" aria-hidden />
              <span className="font-semibold">{m.second_half_started_at ? "Second half" : "First half"}</span>
              <span className="font-display text-xl tabular">{clock(periodStart, now)}</span>
              <span className="opacity-70">of {m.half_length_minutes}:00</span>
            </>
          ) : (
            <span className="font-semibold">
              {m.status === "half_time" ? "Half-time" : m.status === "finished" ? "Full-time" : m.status === "delayed" ? "Delayed" : m.status === "postponed" ? "Postponed" : fmtLongDay(m.planned_kickoff_at)}
            </span>
          )}
        </div>
      </section>

      {!ready && (
        <p className="rounded-lg border border-saffron px-4 py-3 text-sm">
          Both teams must be set before kick-off. For knockouts, use &ldquo;Update bracket&rdquo; on the Schedule page, or pick the teams on the Matches page.
        </p>
      )}

      {error && <p role="alert" className="rounded-lg border border-card-red px-4 py-3 text-sm text-card-red">{error}</p>}

      {statusAction && (
        <button className="btn btn-accent w-full py-4 text-lg" disabled={busy || !ready}
          onClick={async () => {
            if (statusAction.label === "Full-time" && !(await confirm({ title: "End the match?", message: "The result will count in the standings.", confirmLabel: "End match" }))) return;
            updateMatch(statusAction.patch as Partial<MatchView>);
          }}>
          {statusAction.label}
        </button>
      )}

      {live && (
        <div className="grid grid-cols-2 gap-3">
          {(["home", "away"] as const).map((side) => (
            <div key={side} className="space-y-2">
              <div className="truncate text-center text-sm font-medium text-muted">{side === "home" ? m.home_name : m.away_name}</div>
              <button className="btn btn-primary w-full py-5 text-lg" onClick={() => openDraft(side, "goal")}>Goal</button>
              <button className="btn btn-ghost w-full py-3" onClick={() => openDraft(side, "card")}>Card</button>
            </div>
          ))}
        </div>
      )}

      {m.status === "finished" && isKnockout && m.home_score === m.away_score && (
        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="mb-1 font-semibold">Penalty shoot-out</h2>
          <p className="mb-3 text-sm text-muted">A drawn knockout needs a winner before the next round can be filled.</p>
          <form className="flex items-end gap-3" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            updateMatch({ home_penalties: Number(f.get("hp")), away_penalties: Number(f.get("ap")) });
          }}>
            <label className="flex-1 text-sm">{m.home_name}<input name="hp" type="number" min={0} required className="field mt-1" defaultValue={m.home_penalties ?? ""} /></label>
            <label className="flex-1 text-sm">{m.away_name}<input name="ap" type="number" min={0} required className="field mt-1" defaultValue={m.away_penalties ?? ""} /></label>
            <button className="btn btn-primary" disabled={busy}>Save</button>
          </form>
        </section>
      )}

      <section>
        <h2 className="mb-2 font-display text-2xl font-semibold">Events</h2>
        {events.length ? (
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {events.map((e) => {
              const forHome = e.type === "own_goal" ? e.team_entry_id === m.away_entry_id : e.team_entry_id === m.home_entry_id;
              return (
                <li key={e.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="w-9 font-display text-lg font-semibold tabular text-muted">{e.minute != null ? `${e.minute}'` : ""}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{EVENT_LABEL[e.type]}</span>
                    <span className="text-muted">, {e.player_name ?? "unknown player"}{e.assist_name ? ` (assist ${e.assist_name})` : ""}</span>
                    <span className="block text-xs text-muted">{forHome ? m.home_name : m.away_name}</span>
                  </span>
                  <button className="rounded px-2 py-1 text-sm text-card-red hover:bg-paper" onClick={() => deleteEvent(e)}>Remove</button>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-muted">No events yet.</p>}
      </section>

      <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">Fix the match status</summary>
        <p className="mt-2 text-muted">Use this to correct a mistake, e.g. full-time pressed too early.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {m.status === "finished" && <button className="btn btn-ghost" disabled={busy} onClick={() => updateMatch({ status: "live", finished_at: null })}>Reopen match</button>}
          {m.status === "live" && m.second_half_started_at && <button className="btn btn-ghost" disabled={busy} onClick={() => updateMatch({ status: "half_time", second_half_started_at: null })}>Back to half-time</button>}
          {m.status === "half_time" && <button className="btn btn-ghost" disabled={busy} onClick={() => updateMatch({ status: "live" })}>Back to first half</button>}
          {live && !m.second_half_started_at && <button className="btn btn-ghost" disabled={busy} onClick={() => updateMatch({ status: "scheduled", actual_kickoff_at: null })}>Undo kick-off</button>}
          {(m.status === "scheduled" || m.status === "postponed") && <button className="btn btn-ghost" disabled={busy} onClick={() => updateMatch({ status: "delayed" })}>Mark delayed</button>}
          {m.status !== "postponed" && m.status !== "finished" && <button className="btn btn-ghost" disabled={busy} onClick={async () => { if (await confirm({ title: "Postpone this match?", confirmLabel: "Postpone" })) updateMatch({ status: "postponed" }); }}>Postpone</button>}
        </div>
      </details>

      {draft && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={() => !busy && setDraft(null)}>
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-paper p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}
            role="dialog" aria-label={draft.kind === "goal" ? "Add goal" : "Add card"}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold">
                {draft.kind === "goal" ? "Goal for " : "Card for "}{draft.side === "home" ? m.home_name : m.away_name}
              </h2>
              <button className="text-2xl leading-none text-muted" onClick={() => setDraft(null)} aria-label="Close">×</button>
            </div>

            <div className="mb-4 grid grid-cols-3 gap-2">
              {(draft.kind === "goal" ? (["goal", "penalty_goal", "own_goal"] as const) : (["yellow", "red"] as const)).map((t) => (
                <button key={t} type="button" aria-pressed={draft.type === t}
                  onClick={() => setDraft({ ...draft, type: t, player: null, assist: null })}
                  className={`rounded-lg border px-2 py-2.5 text-sm font-medium ${draft.type === t ? "border-ink bg-ink text-paper" : "border-line bg-surface"}`}>
                  {t === "goal" ? "Goal" : t === "penalty_goal" ? "Penalty" : t === "own_goal" ? "Own goal" : t === "yellow" ? "Yellow" : "Red"}
                </button>
              ))}
            </div>

            <p className="mb-2 text-sm font-medium">
              {draft.type === "own_goal" ? `Who scored the own goal? (${scorerSide === "home" ? m.home_name : m.away_name})` : draft.kind === "goal" ? "Scorer" : "Player"}
            </p>
            <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {pickList.map((p) => (
                <button key={p.player_id} type="button" aria-pressed={draft.player === p.player_id}
                  onClick={() => setDraft({ ...draft, player: p.player_id, assist: draft.assist === p.player_id ? null : draft.assist })}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm ${draft.player === p.player_id ? "border-pitch bg-pitch text-pitch-ink" : "border-line bg-surface"}`}>
                  <span className="w-6 font-display text-base font-bold tabular">{p.jersey_no ?? ""}</span>
                  <span className="truncate">{p.full_name}</span>
                </button>
              ))}
              {pickList.length === 0 && <p className="col-span-full text-sm text-muted">No squad registered. The event will be saved without a player.</p>}
            </div>

            {draft.type === "goal" && pickList.length > 1 && (
              <>
                <p className="mb-2 text-sm font-medium">Assist <span className="font-normal text-muted">(optional)</span></p>
                <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {pickList.filter((p) => p.player_id !== draft.player).map((p) => (
                    <button key={p.player_id} type="button" aria-pressed={draft.assist === p.player_id}
                      onClick={() => setDraft({ ...draft, assist: draft.assist === p.player_id ? null : p.player_id })}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm ${draft.assist === p.player_id ? "border-ink bg-ink text-paper" : "border-line bg-surface"}`}>
                      <span className="w-6 font-display text-base font-bold tabular">{p.jersey_no ?? ""}</span>
                      <span className="truncate">{p.full_name}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="flex items-end gap-3">
              <label className="w-28 text-sm font-medium">
                Minute
                <input type="number" inputMode="numeric" min={0} className="field mt-1" value={draft.minute}
                  onChange={(e) => setDraft({ ...draft, minute: e.target.value })} />
              </label>
              <button className="btn btn-primary flex-1 py-3 text-base" disabled={busy || (pickList.length > 0 && !draft.player)} onClick={saveDraft}>
                {busy ? "Saving…" : `Save ${draft.kind}`}
              </button>
            </div>
            {pickList.length > 0 && !draft.player && <p className="mt-2 text-xs text-muted">Choose a player to save.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
