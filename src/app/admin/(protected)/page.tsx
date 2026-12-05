import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSelected } from "@/lib/data";
import { localDay } from "@/lib/format";
import { isLive } from "@/lib/match";
import type { MatchView } from "@/lib/types";
import { MatchRow } from "@/components/MatchRow";

export default async function AdminDashboard() {
  const supabase = await createClient();
  const found = await getSelected();
  const edition = found?.edition ?? null;
  const categoryIds = (found?.categories ?? []).map((c) => c.id);
  const catCount = categoryIds.length;

  // Everything counted here belongs to the edition being viewed: teams and players of other editions don't count.
  const edId = edition?.id as string | undefined;
  const [matchesRes, entryRes, currentRes, squadRes] = await Promise.all([
    edId ? supabase.from("v_matches").select("*").eq("edition_id", edId).order("planned_kickoff_at").order("created_at") : Promise.resolve({ data: [] }),
    edId ? supabase.from("v_entries").select("id", { count: "exact", head: true }).eq("edition_id", edId) : Promise.resolve({ count: 0 }),
    supabase.from("editions").select("id", { count: "exact", head: true }).eq("is_current", true),
    catCount ? supabase.from("v_squads").select("id", { count: "exact", head: true }).in("category_id", categoryIds) : Promise.resolve({ count: 0 }),
  ]);
  // With no edition marked current, the public site falls back to the newest one. Say so, so it gets marked.
  const noneCurrent = !!edition && (currentRes.count ?? 0) === 0;
  const matches = (matchesRes.data as MatchView[]) ?? [];
  const entryCount = entryRes.count ?? 0;
  const squadCount = squadRes.count ?? 0;

  const live = matches.filter((m) => m.status === "live" || m.status === "half_time");
  const today = matches.filter((m) => m.match_day === localDay());
  const next = matches.find((m) => m.status === "scheduled" || m.status === "delayed");

  // The matches that need the admin now: every live one, or else the next to kick off.
  const focus = live.length ? live : next ? [next] : [];

  /** The same card visitors see, leading to the match's live control. Only the match to run now carries the button. */
  const card = (m: MatchView) => {
    const now = focus.includes(m);
    return (
      <MatchRow
        key={m.id}
        m={m}
        href={`/admin/live/${m.id}`}
        footer={now && (
          <span className="flex justify-center">
            <span className="btn btn-accent px-4 py-1.5 text-sm">Open live control</span>
          </span>
        )}
      />
    );
  };

  const steps = [
    { done: !!edition, label: "Create the edition and mark it current", href: "/admin/editions" },
    { done: catCount > 0, label: "Add categories (Open, Veterans 30+, Women)", href: "/admin/categories" },
    { done: entryCount > 0, label: "Add teams with logos, each in a category", href: "/admin/teams" },
    { done: squadCount > 0, label: "Open each team and add its players", href: "/admin/teams" },
    { done: matches.length > 0, label: "Create the match schedule", href: "/admin/matches" },
  ];
  const setupDone = steps.every((s) => s.done);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-4xl font-bold">{edition?.name ?? "Welcome"}</h1>
        <p className="mt-1 text-muted">
          {matches.length} matches, {matches.filter((m) => m.status === "finished").length} played, {entryCount} team entries
        </p>
      </div>

      {noneCurrent && (
        <p role="status" className="rounded-xl border border-saffron bg-surface px-5 py-4 text-sm">
          No edition is marked to show on the public site, so visitors see the newest one. Open{" "}
          <Link href="/admin/editions" className="font-medium underline underline-offset-4">Editions</Link>, choose the edition
          and tick &ldquo;Show this edition on the public site&rdquo;.
        </p>
      )}

      {/* The match to run next, when it is not already in today's list below. */}
      {focus.filter((m) => !today.includes(m)).map((m) => (
        <section key={m.id}>
          <h2 className="mb-2 font-display text-2xl font-semibold">{isLive(m.status) ? "Live now" : "Next up"}</h2>
          {card(m)}
        </section>
      ))}

      {!setupDone && (
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="font-display text-2xl font-semibold">Set up the tournament</h2>
          <ol className="mt-3 space-y-2">
            {steps.map((s, i) => (
              <li key={s.label} className="flex items-center gap-3">
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${s.done ? "bg-win text-white" : "border border-line text-muted"}`}>
                  {s.done ? "✓" : i + 1}
                </span>
                <Link href={s.href} className={`hover:underline ${s.done ? "text-muted line-through" : "font-medium"}`}>{s.label}</Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="font-display text-2xl font-semibold">Today</h2>
          <Link href="/admin/schedule" className="text-sm font-medium text-pitch underline-offset-4 hover:underline dark:text-saffron">Full schedule</Link>
        </div>
        {today.length ? <div className="space-y-3">{today.map(card)}</div> : <p className="text-sm text-muted">No matches today.</p>}
      </section>
    </div>
  );
}
