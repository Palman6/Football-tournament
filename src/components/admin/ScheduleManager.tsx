"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { selectedEdition } from "@/lib/edition";
import { fmtMatchDay, localDay, TBD_DAY } from "@/lib/format";
import type { Category, MatchView } from "@/lib/types";
import { MatchRow } from "@/components/MatchRow";

/** First knockout rounds on offer, by how many teams play in them. */
const ROUNDS: Record<number, string> = { 2: "Final only", 4: "Semi-finals", 8: "Quarter-finals", 16: "Round of 16" };

/** What "Generate knockouts" will create for a category, in words, before it is pressed. */
function knockoutPlan(teams: number, groups: number, third: boolean) {
  const matches = teams - 1 + (third && teams >= 4 ? 1 : 0);
  const pairing =
    groups >= 2 && groups * 2 === teams ? "Each group winner meets the runner-up of the neighbouring group (A1 v B2, B1 v A2)."
    : groups >= 2 && groups === teams ? "Group winners only (A1 v B1)."
    : teams === 2 ? "1st v 2nd in the table."
    : `Seeded from the ${groups >= 2 ? "overall table" : "table"}: 1st v ${teams === 4 ? "4th" : `${teams}th`}, 2nd v ${teams === 4 ? "3rd" : `${teams - 1}th`}${teams > 4 ? ", and so on" : ""}.`;
  return `${matches === 1 ? "1 match: the final." : `${matches} matches, down to the final.`} ${pairing}`;
}

type Gap = { entry_id: string; team_name: string; match_id: string; next_match_id: string; gap_minutes: number; matches_between: number };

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
  // Teams per category, and how many of its groups have teams: decides which knockout rounds are offered.
  const [entries, setEntries] = useState<{ category_id: string; group_id: string | null }[]>([]);
  // The category whose "Generate knockouts" choices are open, with what is chosen so far.
  const [gen, setGen] = useState<{ cat: string; teams: number; third: boolean } | null>(null);

  const load = useCallback(async () => {
    const ed = await selectedEdition(supabase);
    if (!ed) return setNoEdition(true);
    const edId = ed.id;
    const [m, c, g, e] = await Promise.all([
      // Matches without a date come last, in the order they were created (bracket order for generated knockouts).
      supabase.from("v_matches").select("*").eq("edition_id", edId).order("planned_kickoff_at").order("created_at"),
      supabase.from("categories").select("*").eq("edition_id", edId).order("sort_order"),
      supabase.from("v_team_schedule_gaps").select("*").lte("matches_between", 0),
      supabase.from("v_entries").select("category_id,group_id").eq("edition_id", edId),
    ]);
    setEntries((e.data as { category_id: string; group_id: string | null }[]) ?? []);
    setMatches((m.data as MatchView[]) ?? []);
    setCategories((c.data as Category[]) ?? []);
    setGaps((g.data as Gap[]) ?? []);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  // Matches without a date get a tab of their own, after the days.
  const days = useMemo(() => {
    const dated = [...new Set(matches.map((m) => m.match_day).filter((d): d is string => !!d))];
    return matches.some((m) => !m.match_day) ? [...dated, TBD_DAY] : dated;
  }, [matches]);
  const activeDay = day && days.includes(day) ? day : days.includes(localDay()) ? localDay() : days[0];
  const dayMatches = matches.filter((m) => (m.match_day ?? TBD_DAY) === activeDay);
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

  async function generate(cat: Category) {
    if (!gen) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("generate_knockouts", { p_category: cat.id, p_teams: gen.teams, p_third_place: gen.third });
    setBusy(false);
    setGen(null);
    setMessage(error
      // PGRST202: the database has no such function yet, because it is older than the code.
      ? { ok: false, text: error.code === "PGRST202"
          ? "The database needs a one-time update first. Open the file supabase/upgrade.sql, copy everything in it, paste it into the Supabase SQL Editor and press Run. Then try again."
          : error.message }
      : { ok: true, text: `${cat.name}: created ${data} knockout ${data === 1 ? "match" : "matches"} with no date yet. They are under the TBD tab; set each date under Matches.` });
    if (!error) setDay(TBD_DAY);
    load();
  }

  if (noEdition) {
    return <p>No current edition. Create one under <Link href="/admin/editions" className="underline">Editions</Link> and tick &ldquo;Show this edition on the public site&rdquo;.</p>;
  }

  const hasKnockouts = (c: Category) => matches.some((m) => m.category_id === c.id && m.stage !== "group");
  const teamsIn = (c: Category) => entries.filter((e) => e.category_id === c.id).length;
  const groupsIn = (c: Category) => new Set(entries.filter((e) => e.category_id === c.id && e.group_id).map((e) => e.group_id)).size;
  /** Rounds a category has enough teams for, and the one that fits its groups (two through per group). */
  const roundsFor = (c: Category) => [2, 4, 8, 16].filter((n) => n <= teamsIn(c));
  const defaultRound = (c: Category) => {
    const sizes = roundsFor(c);
    const g = groupsIn(c);
    return g >= 2 && sizes.includes(g * 2) ? g * 2 : sizes.includes(4) ? 4 : 2;
  };
  // Categories that have a bracket, or enough teams to make one.
  const bracketCats = categories.filter((c) => hasKnockouts(c) || teamsIn(c) >= 2);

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

      {bracketCats.length > 0 && (
        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Knockout bracket</h2>
          <p className="mb-3 text-sm text-muted">
            Create a category&rsquo;s knockout matches in one go. Their teams fill in by themselves: from the group tables once every
            team has played every other in its group, and from each knockout result as it ends. &ldquo;Update bracket&rdquo; does
            the same by hand, if a place is still waiting.
          </p>
          <div className="flex flex-wrap gap-2">
            {bracketCats.map((c) => {
              const dot = <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c.badge_color }} aria-hidden />;
              return hasKnockouts(c) ? (
                <button key={c.id} className="btn btn-ghost" disabled={busy} onClick={() => resolve(c)}>{dot}Update {c.name} bracket</button>
              ) : (
                <button key={c.id} className="btn btn-accent" disabled={busy} aria-expanded={gen?.cat === c.id}
                  onClick={() => { setMessage(null); setGen(gen?.cat === c.id ? null : { cat: c.id, teams: defaultRound(c), third: false }); }}>
                  {dot}Generate {c.name} knockouts
                </button>
              );
            })}
          </div>
          {categories.filter((c) => gen?.cat === c.id).map((c) => (
            <div key={c.id} className="mt-3 space-y-3 rounded-lg bg-paper p-3 text-sm">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex items-center gap-2">
                  <span className="font-medium">{c.name} starts with</span>
                  <select className="field w-auto" value={gen!.teams} onChange={(e) => setGen({ ...gen!, teams: Number(e.target.value) })}>
                    {roundsFor(c).map((n) => <option key={n} value={n}>{ROUNDS[n]}{n > 2 ? ` (${n} teams)` : ""}</option>)}
                  </select>
                </label>
                {gen!.teams >= 4 && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="h-5 w-5 accent-[var(--pitch)]" checked={gen!.third} onChange={(e) => setGen({ ...gen!, third: e.target.checked })} />
                    <span>Third-place match</span>
                  </label>
                )}
              </div>
              <p className="text-muted">
                {knockoutPlan(gen!.teams, groupsIn(c), gen!.third)} They are created with no date (TBD): set each one under Matches.
              </p>
              <div className="flex gap-2">
                <button className="btn btn-accent" disabled={busy} onClick={() => generate(c)}>Create matches</button>
                <button className="btn btn-ghost" onClick={() => setGen(null)}>Cancel</button>
              </div>
            </div>
          ))}
        </section>
      )}

      {days.length > 0 ? (
        <nav aria-label="Day" className="scroll-strip">
          <ul className="flex gap-2">
            {days.map((d, i) => (
              <li key={d}>
                <button onClick={() => setDay(d)} aria-pressed={d === activeDay}
                  className={`whitespace-nowrap rounded-lg border px-3.5 py-2 text-sm ${d === activeDay ? "border-ink bg-ink text-paper" : "border-line bg-surface"}`}>
                  {d === TBD_DAY
                    ? <><span className="font-semibold">TBD</span> <span className="opacity-75">No date yet</span></>
                    : <><span className="font-semibold">Day {i + 1}</span> <span className="opacity-75">{fmtMatchDay(d)}</span></>}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      ) : (
        <p className="text-muted">No matches yet. <Link href="/admin/matches" className="underline">Add the first match</Link>.</p>
      )}

      {/* The same cards as the dashboard and the public site, so team names are never cut short on a phone. */}
      <ol className="space-y-3">
        {dayMatches.map((m, i) => {
          const warn = backToBack(m.id);
          // Moving a match by minutes needs a time to move from.
          const canShift = !!m.planned_kickoff_at && (m.status === "scheduled" || m.status === "delayed");
          return (
            <li key={m.id}>
              <MatchRow
                m={m}
                href={null}
                footer={
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm text-muted">Match {i + 1}{m.code ? `, ${m.code}` : ""}</span>
                      <span className="flex gap-2">
                        {!m.planned_kickoff_at && <Link href="/admin/matches" className="btn btn-ghost px-3 py-1.5 text-sm">Set date</Link>}
                        {canShift && (
                          <button className="btn btn-ghost px-3 py-1.5 text-sm" onClick={() => { setShiftFrom(m.id); setMessage(null); }}>Push back</button>
                        )}
                        <Link href={`/admin/live/${m.id}`} className="btn btn-accent px-3 py-1.5 text-sm">Live control</Link>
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
                  </>
                }
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
