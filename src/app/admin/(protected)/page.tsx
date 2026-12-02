import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSelectedEdition } from "@/lib/data";
import { fmtTime, localDay } from "@/lib/format";
import type { MatchView } from "@/lib/types";

export default async function AdminDashboard() {
  const supabase = await createClient();
  const edition = await getSelectedEdition();

  // Everything counted here belongs to the edition being viewed: teams and players of other editions don't count.
  const edId = edition?.id as string | undefined;
  const [catRes, matchesRes, entryRes] = await Promise.all([
    edId ? supabase.from("categories").select("id").eq("edition_id", edId) : Promise.resolve({ data: [] }),
    edId ? supabase.from("v_matches").select("*").eq("edition_id", edId).order("planned_kickoff_at") : Promise.resolve({ data: [] }),
    edId ? supabase.from("v_entries").select("id", { count: "exact", head: true }).eq("edition_id", edId) : Promise.resolve({ count: 0 }),
  ]);
  // With no edition marked current, the public site falls back to the newest one. Say so, so it gets marked.
  const noneCurrent = !!edition && ((await supabase.from("editions").select("id", { count: "exact", head: true }).eq("is_current", true)).count ?? 0) === 0;
  const categoryIds = ((catRes.data ?? []) as { id: string }[]).map((c) => c.id);
  const catCount = categoryIds.length;
  const matches = (matchesRes.data as MatchView[]) ?? [];
  const entryCount = entryRes.count ?? 0;
  const squadCount = catCount
    ? (await supabase.from("v_squads").select("id", { count: "exact", head: true }).in("category_id", categoryIds)).count ?? 0
    : 0;

  const live = matches.filter((m) => m.status === "live" || m.status === "half_time");
  const today = matches.filter((m) => m.match_day === localDay());
  const next = matches.find((m) => m.status === "scheduled" || m.status === "delayed");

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

      {live.length > 0 && (
        <section className="space-y-2">
          {live.map((m) => (
            <Link key={m.id} href={`/admin/live/${m.id}`} className="flex items-center gap-4 rounded-xl bg-pitch px-5 py-4 text-pitch-ink">
              <span className="rounded-full bg-saffron px-3 py-1 text-sm font-semibold text-saffron-ink">Live now</span>
              <span className="min-w-0 flex-1 truncate font-display text-2xl font-semibold">
                {m.home_name} {m.home_score}–{m.away_score} {m.away_name}
              </span>
              <span className="font-medium">Open live control</span>
            </Link>
          ))}
        </section>
      )}

      {!live.length && next && (
        <Link href={`/admin/live/${next.id}`} className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface px-5 py-4">
          <span className="text-sm text-muted">Next up, {fmtTime(next.planned_kickoff_at)}</span>
          <span className="min-w-0 flex-1 truncate font-display text-2xl font-semibold">{next.home_name} v {next.away_name}</span>
          <span className="btn btn-accent">Open live control</span>
        </Link>
      )}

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
        {today.length ? (
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {today.map((m) => (
              <li key={m.id}>
                <Link href={`/admin/live/${m.id}`} className="flex items-center gap-4 px-4 py-2.5 hover:bg-paper">
                  <span className="w-20 shrink-0 whitespace-nowrap font-display text-lg font-semibold tabular">{fmtTime(m.planned_kickoff_at)}</span>
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: m.badge_color }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate">
                    {m.home_name} {m.status === "scheduled" || m.status === "delayed" ? "v" : `${m.home_score}–${m.away_score}`} {m.away_name}
                  </span>
                  <span className="text-xs text-muted">{m.status === "finished" ? "FT" : m.status === "scheduled" ? "" : m.status.replace("_", "-")}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted">No matches today.</p>}
      </section>
    </div>
  );
}
