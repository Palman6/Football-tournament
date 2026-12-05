"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { selectedEdition } from "@/lib/edition";
import { TeamBadge } from "@/components/TeamBadge";
import { CategoryBadge } from "@/components/CategoryBadge";
import { errorText } from "./CrudManager";
import { ImageField, removeMedia } from "./ImageField";
import { FilterPills } from "./FilterPills";
import { Pager, usePaged } from "@/components/Pager";
import { PAGE_SIZE } from "@/lib/stats";

type Team = {
  id: string; name: string; short_name: string | null; logo_url: string | null; home_town: string | null;
  /** Every category the team has been entered in, in any edition, with that edition's name. */
  team_entries: { category: { edition: { name: string } | null } | null }[];
};
type Entry = { id: string; team_id: string; category_id: string; category_name: string; category_short: string | null; badge_color: string; group_code: string | null };
type Option = { id: string; label: string; category_id?: string; badge_color?: string };
type Draft = { mode: "new" | "existing"; team_id: string; name: string; short_name: string; logo_url: string | null; category_id: string; group_id: string };

/** Pill for teams that are in no category, in any edition. */
const LOOSE = "loose";
/** Matches no row: used when there is no edition, or it has no categories. */
const NO_ID = "00000000-0000-0000-0000-000000000000";

const editionsOf = (t: Team) => [...new Set(t.team_entries.map((e) => e.category?.edition?.name).filter(Boolean))];

export function TeamsManager() {
  const supabase = createClient();
  const router = useRouter();
  const [teams, setTeams] = useState<Team[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [squadCounts, setSquadCounts] = useState<Record<string, number>>({});
  const [categories, setCategories] = useState<Option[]>([]);
  const [groups, setGroups] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // Entries, squads, categories and groups are those of the edition chosen in the header.
    const ed = await selectedEdition(supabase);
    const edId = ed?.id ?? NO_ID;
    const cats = ed?.categoryFilter ?? [NO_ID];
    const [t, e, s, c, g] = await Promise.all([
      // Every team: the list shows the ones entered in this edition, and "Existing team" offers the rest.
      supabase.from("teams").select("id,name,short_name,logo_url,home_town,team_entries(category:categories(edition:editions(name)))").order("name"),
      supabase.from("v_entries").select("id,team_id,category_id,category_name,category_short,badge_color,group_code").eq("edition_id", edId).order("category_sort"),
      supabase.from("v_squads").select("team_entry_id").in("category_id", cats),
      supabase.from("categories").select("id,label:name,badge_color").eq("edition_id", edId).order("sort_order"),
      supabase.from("v_group_options").select("id,label,category_id").in("category_id", cats).order("label"),
    ]);
    setTeams((t.data as unknown as Team[]) ?? []);
    setEntries((e.data as Entry[]) ?? []);
    const counts: Record<string, number> = {};
    for (const r of (s.data as { team_entry_id: string }[]) ?? []) counts[r.team_entry_id] = (counts[r.team_entry_id] ?? 0) + 1;
    setSquadCounts(counts);
    setCategories((c.data as Option[]) ?? []);
    setGroups((g.data as Option[]) ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  const entriesByTeam = useMemo(() => {
    const out: Record<string, Entry[]> = {};
    for (const e of entries) (out[e.team_id] ??= []).push(e);
    return out;
  }, [entries]);

  // A team belongs to an edition through a category. Teams of other editions are left out of the list.
  const here = teams.filter((t) => entriesByTeam[t.id]);
  const loose = teams.filter((t) => t.team_entries.length === 0);
  const notHere = teams.filter((t) => !entriesByTeam[t.id]);

  const view = category === LOOSE && !loose.length ? "" : category;
  const term = search.trim().toLowerCase();
  const visible = (view === LOOSE ? loose : here).filter((t) => {
    if (view && view !== LOOSE && !entriesByTeam[t.id]!.some((e) => e.category_id === view)) return false;
    return !term || `${t.name} ${t.short_name ?? ""} ${t.home_town ?? ""}`.toLowerCase().includes(term);
  });
  // Ten teams at a time. A new search or filter starts again from the first page.
  const paged = usePaged(visible, `${view}|${search}`);

  function startDraft() {
    setFormError(null);
    const chosen = view && view !== LOOSE ? view : categories.length === 1 ? categories[0]!.id : "";
    setDraft({ mode: "new", team_id: "", name: "", short_name: "", logo_url: null, category_id: chosen, group_id: "" });
  }

  /** Close the form without saving, deleting a logo uploaded in it. */
  function closeDraft() {
    removeMedia([draft?.logo_url]);
    setDraft(null);
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !draft.category_id) return;
    setSaving(true);
    setFormError(null);
    let teamId = draft.team_id;
    if (draft.mode === "new") {
      const name = draft.name.trim();
      const { data, error } = await supabase.from("teams")
        .insert({ name, short_name: draft.short_name.trim() || null, logo_url: draft.logo_url })
        .select("id").single();
      if (error || !data) {
        setSaving(false);
        // Team names are unique across editions, so a returning team is added again rather than created again.
        const same = error?.code === "23505" ? teams.find((t) => t.name === name) : undefined;
        return setFormError(
          !same ? errorText(error)
            : entriesByTeam[same.id] ? `“${same.name}” is already in this edition.`
            : `A team called “${same.name}” already exists. Choose “Existing team” above to add it to this edition.`,
        );
      }
      teamId = data.id;
    }
    const { error } = await supabase.from("team_entries")
      .insert({ team_id: teamId, category_id: draft.category_id, group_id: draft.group_id || null });
    if (error) {
      setSaving(false);
      load();
      if (draft.mode === "existing") return setFormError(errorText(error));
      // The team itself was saved and now owns the logo. Carry on as "Existing team", so saving again only retries the category.
      setDraft({ ...draft, mode: "existing", team_id: teamId, logo_url: null });
      return setFormError(`The team was created, but could not be added to the category: ${errorText(error)}`);
    }
    // A logo uploaded under "New team" before switching to "Existing team" is not used.
    if (draft.mode === "existing") removeMedia([draft.logo_url]);
    router.push(`/admin/teams/${teamId}`);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="font-display text-4xl font-bold">Teams</h1>
        </div>
        <button className="btn btn-primary" onClick={startDraft}>Add team</button>
      </div>

      <div className="mb-3 space-y-2">
        <FilterPills
          options={[...categories, ...(loose.length ? [{ id: LOOSE, label: `Not in a category (${loose.length})` }] : [])]}
          value={view} onChange={setCategory} allLabel="All teams" label="Filter by category"
          colors={Object.fromEntries(categories.map((c) => [c.id, c.badge_color ?? ""]))} />
        {view === LOOSE && (
          <p className="max-w-2xl text-sm text-muted">These teams are in no category, in any edition. Open one and use &ldquo;Edit team&rdquo; to put it in a category of this edition.</p>
        )}
        <input className="field max-w-xs" type="search" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" />
      </div>

      {loading ? (
        <p className="py-6 text-center text-muted">Loading…</p>
      ) : visible.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line bg-surface/60 px-5 py-10 text-center text-muted">
          {term ? "No teams match your search."
            : view ? "No teams in this category yet."
            : categories.length === 0 ? (
              <>This edition has no categories yet. Add one under <Link href="/admin/categories" className="font-medium text-ink underline underline-offset-4">Categories</Link>, then add its teams here.</>
            ) : "No teams in this edition yet. Use “Add team” to add one."}
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {paged.shown.map((t) => {
            const teamEntries = (entriesByTeam[t.id] ?? []).filter((e) => view === LOOSE || !view || e.category_id === view);
            return (
              <li key={t.id}>
                <Link href={`/admin/teams/${t.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper">
                  <TeamBadge name={t.name} logo={t.logo_url} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{t.name}</div>
                    {teamEntries.length ? (
                      <div className="flex flex-wrap gap-x-4 gap-y-0.5">
                        {teamEntries.map((e) => (
                          <span key={e.id} className="inline-flex items-center gap-1.5 text-xs text-muted">
                            <CategoryBadge name={`${e.category_short ?? e.category_name}${e.group_code ? `, Group ${e.group_code}` : ""}`} color={e.badge_color} />
                            <span>· {squadCounts[e.id] ?? 0} players</span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-muted">Not in a category yet</div>
                    )}
                  </div>
                  <span aria-hidden className="text-muted">›</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={paged.page} total={visible.length} onPage={paged.setPage} />
      {visible.length <= PAGE_SIZE && <p className="mt-2 text-xs text-muted">{visible.length} shown</p>}

      {draft && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={() => !saving && closeDraft()}>
          <form onSubmit={create} onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-lg flex-col bg-paper shadow-xl" aria-label="Add team">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="font-display text-2xl font-semibold">Add team</h2>
              <button type="button" className="text-2xl leading-none text-muted" onClick={closeDraft} aria-label="Close">×</button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
              {categories.length === 0 ? (
                <p className="rounded-lg border border-saffron px-4 py-3 text-sm">
                  This edition has no categories yet. A team joins an edition through a category, so add one
                  under <Link href="/admin/categories" className="font-medium underline underline-offset-4">Categories</Link> first.
                </p>
              ) : (
                <>
                  {notHere.length > 0 && (
                    <div className="inline-flex rounded-lg border border-line p-0.5 text-sm">
                      {(["new", "existing"] as const).map((v) => (
                        <button key={v} type="button" aria-pressed={draft.mode === v} onClick={() => { setFormError(null); setDraft({ ...draft, mode: v }); }}
                          className={`rounded-md px-3 py-1.5 font-medium ${draft.mode === v ? "bg-ink text-paper" : "text-muted"}`}>
                          {v === "new" ? "New team" : "Existing team"}
                        </button>
                      ))}
                    </div>
                  )}
                  {draft.mode === "new" ? (
                    <>
                      <div>
                        <label htmlFor="nt-name" className="mb-1 block text-sm font-medium">Name<span className="text-card-red"> *</span></label>
                        <input id="nt-name" className="field" required autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                      </div>
                      <div>
                        <label htmlFor="nt-short" className="mb-1 block text-sm font-medium">Short name</label>
                        <input id="nt-short" className="field" placeholder="PVF" value={draft.short_name} onChange={(e) => setDraft({ ...draft, short_name: e.target.value })} />
                      </div>
                      <div>
                        <span className="mb-1 block text-sm font-medium">Logo</span>
                        <ImageField value={draft.logo_url} folder="teams" maxSize={512} onChange={(url) => setDraft((d) => d && { ...d, logo_url: url })} />
                      </div>
                    </>
                  ) : (
                    <div>
                      <label htmlFor="nt-team" className="mb-1 block text-sm font-medium">Team<span className="text-card-red"> *</span></label>
                      <select id="nt-team" className="field" required value={draft.team_id} onChange={(e) => setDraft({ ...draft, team_id: e.target.value })}>
                        <option value="">Choose team…</option>
                        {notHere.map((t) => (
                          <option key={t.id} value={t.id}>{t.name}{editionsOf(t).length ? ` (${editionsOf(t).join(", ")})` : ""}</option>
                        ))}
                      </select>
                      <p className="mt-1 text-xs text-muted">
                        Teams that are not in this edition yet, such as those from an earlier one. The team keeps its name and logo.
                        Its squad starts empty here, so add its players on the team&rsquo;s page.
                      </p>
                    </div>
                  )}
                  <div>
                    <label htmlFor="nt-cat" className="mb-1 block text-sm font-medium">Category<span className="text-card-red"> *</span></label>
                    <select id="nt-cat" className="field" required value={draft.category_id} onChange={(e) => setDraft({ ...draft, category_id: e.target.value, group_id: "" })}>
                      <option value="">Choose category…</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                    <p className="mt-1 text-xs text-muted">You can add more categories on the team&rsquo;s page.</p>
                  </div>
                  {draft.category_id && groups.some((g) => g.category_id === draft.category_id) && (
                    <div>
                      <label htmlFor="nt-group" className="mb-1 block text-sm font-medium">Group</label>
                      <select id="nt-group" className="field" value={draft.group_id} onChange={(e) => setDraft({ ...draft, group_id: e.target.value })}>
                        <option value="">None</option>
                        {groups.filter((g) => g.category_id === draft.category_id).map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                      </select>
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="border-t border-line px-5 py-4">
              {formError && <p role="alert" className="mb-3 rounded-md border border-card-red px-3 py-2 text-sm text-card-red">{formError}</p>}
              <div className="flex items-center gap-2">
                {categories.length > 0 && (
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    {saving ? "Saving…" : draft.mode === "new" ? "Save and add players" : "Add team and open it"}
                  </button>
                )}
                <button type="button" className="btn btn-ghost" onClick={closeDraft} disabled={saving}>{categories.length ? "Cancel" : "Close"}</button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
