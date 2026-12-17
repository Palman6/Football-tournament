"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { selectedEdition } from "@/lib/edition";
import { TeamBadge } from "@/components/TeamBadge";
import { POSITION_LABEL } from "@/lib/format";
import type { EntryView, SquadView } from "@/lib/types";
import { errorText } from "./CrudManager";
import { ImageField, removeMedia } from "./ImageField";
import { useConfirm } from "./ConfirmDialog";
import { TABLE_HEAD, TABLE_STRIPE } from "@/components/ui";

type Team = { id: string; name: string; short_name: string | null; logo_url: string | null; home_town: string | null; founded: number | null; bio: string | null };
type Option = { id: string; label: string; category_id?: string; edition_id?: string };
type Registration = { player_id: string; team_id: string; category_id: string };
/** squad_entries: every squad the player is in, in any edition (empty for a player in no team). */
type Player = { id: string; full_name: string; dob: string | null; squad_entries: { id: string }[] };
type Confirm = ReturnType<typeof useConfirm>[0];

export function TeamDetail({ teamId }: { teamId: string }) {
  const supabase = createClient();
  const router = useRouter();
  const [confirm, confirmDialog] = useConfirm();
  const [team, setTeam] = useState<Team | null>(null);
  const [missing, setMissing] = useState(false);
  const [entries, setEntries] = useState<EntryView[]>([]);
  const [squads, setSquads] = useState<SquadView[]>([]);
  const [categories, setCategories] = useState<Option[]>([]);
  const [groups, setGroups] = useState<Option[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [editing, setEditing] = useState<Team | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [adding, setAdding] = useState(false);
  const [entryDrafts, setEntryDrafts] = useState<Record<string, { group_id: string | null; coach: string }>>({});
  const [newCategory, setNewCategory] = useState("");
  const [newGroup, setNewGroup] = useState("");

  const load = useCallback(async () => {
    // Categories and squads are limited to the edition chosen in the header.
    const ed = await selectedEdition(supabase);
    const edId = ed?.id ?? "00000000-0000-0000-0000-000000000000";
    const cats = ed?.categoryFilter ?? [edId];
    const [t, e, s, c, g, p, r] = await Promise.all([
      supabase.from("teams").select("id,name,short_name,logo_url,home_town,founded,bio").eq("id", teamId).maybeSingle(),
      supabase.from("v_entries").select("*").eq("team_id", teamId).eq("edition_id", edId).order("category_sort"),
      supabase.from("v_squads").select("*").eq("team_id", teamId).in("category_id", cats).order("jersey_no", { nullsFirst: false }).order("full_name"),
      supabase.from("categories").select("id,label:name,edition_id").eq("edition_id", edId).order("sort_order"),
      supabase.from("v_group_options").select("id,label,category_id").in("category_id", cats).order("label"),
      supabase.from("players").select("id,full_name,dob,squad_entries(id)").order("full_name"),
      supabase.from("v_squads").select("player_id,team_id,category_id").in("category_id", cats),
    ]);
    if (!t.data) return setMissing(true);
    setTeam(t.data as Team);
    setEntries((e.data as EntryView[]) ?? []);
    setSquads((s.data as SquadView[]) ?? []);
    setCategories((c.data as Option[]) ?? []);
    setGroups((g.data as Option[]) ?? []);
    setPlayers((p.data as unknown as Player[]) ?? []);
    setRegistrations((r.data as Registration[]) ?? []);
  }, [supabase, teamId]);

  useEffect(() => { load(); }, [load]);

  if (missing) return <p>Team not found. <Link href="/admin/teams" className="underline">Back to teams</Link></p>;
  if (!team) return <p className="text-muted">Loading team…</p>;

  const openCategories = categories.filter((c) => !entries.some((e) => e.category_id === c.id));

  async function saveTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setFormError(null);
    const { error } = await supabase.from("teams").update({
      name: editing.name.trim(),
      short_name: editing.short_name?.trim() || null,
      logo_url: editing.logo_url,
      home_town: editing.home_town?.trim() || null,
      founded: editing.founded || null,
      bio: editing.bio?.trim() || null,
    }).eq("id", teamId);
    const entryErrors = await Promise.all(
      Object.entries(entryDrafts).map(async ([id, d]) =>
        (await supabase.from("team_entries").update({ group_id: d.group_id, coach: d.coach.trim() || null }).eq("id", id)).error),
    );
    setSaving(false);
    load();
    // The team now points at the new logo, so the one it replaced can go.
    if (!error && team!.logo_url !== editing.logo_url) removeMedia([team!.logo_url]);
    const failed = error ?? entryErrors.find(Boolean);
    if (failed) return setFormError(errorText(failed));
    setEditing(null);
  }

  async function deleteTeam() {
    const ok = await confirm({
      title: `Delete ${team!.name}?`,
      message: "Its category entries and squads are removed too. The players themselves are kept. This can't be undone.",
      confirmLabel: "Delete team",
      danger: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("teams").delete().eq("id", teamId);
    if (error) return setFormError(errorText(error));
    removeMedia([team!.logo_url, editing?.logo_url]);
    router.push("/admin/teams");
  }

  /** Close the edit panel without saving, deleting a logo uploaded in it that was never saved. */
  function closeEdit() {
    if (editing && editing.logo_url !== team!.logo_url) removeMedia([editing.logo_url]);
    setEditing(null);
  }

  async function addCategory() {
    if (!newCategory) return;
    setFormError(null);
    const { error } = await supabase.from("team_entries").insert({ team_id: teamId, category_id: newCategory, group_id: newGroup || null });
    if (error) return setFormError(errorText(error));
    setNewCategory("");
    setNewGroup("");
    load();
  }

  async function removeEntry(entry: EntryView) {
    const count = squads.filter((s) => s.team_entry_id === entry.id).length;
    const ok = await confirm({
      title: `Remove ${entry.name} from ${entry.category_name}?`,
      message: `Its squad list for this category (${count} ${count === 1 ? "player" : "players"}) is removed, and the team is taken out of any matches in this category.`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    setFormError(null);
    const { error } = await supabase.from("team_entries").delete().eq("id", entry.id);
    if (error) return setFormError(errorText(error));
    setEntryDrafts(({ [entry.id]: _removed, ...rest }) => rest);
    load();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {confirmDialog}
      <Link href="/admin/teams" className="text-sm text-muted hover:text-ink">‹ All teams</Link>

      <header className="flex flex-wrap items-center gap-4">
        <TeamBadge name={team.name} logo={team.logo_url} size="lg" />
        {/* basis-48: on a phone the name keeps its room and the buttons drop to their own line, instead of sitting on top of it. */}
        <div className="min-w-0 flex-1 basis-48">
          <h1 className="break-words font-display text-4xl font-bold leading-none">{team.name}</h1>
          <p className="mt-1 text-sm text-muted">
            {[team.short_name, team.home_town].filter(Boolean).join(" · ") || "No details yet"}
          </p>
        </div>
        <div className="flex gap-2">
          {entries.length > 0 && <button className="btn btn-primary" onClick={() => setAdding(true)}>Add player</button>}
          <button className="btn btn-ghost" onClick={() => { setFormError(null); setEntryDrafts({}); setEditing({ ...team }); }}>Edit team</button>
        </div>
      </header>


      {entries.length === 0 && (
        <p className="rounded-lg border border-saffron px-4 py-3 text-sm">
          This team isn&rsquo;t in a category of this edition yet. Use &ldquo;Edit team&rdquo; to add it to one, then you can add its players.
        </p>
      )}

      {entries.map((entry) => (
        <SquadSection
          key={entry.id}
          entry={entry}
          squad={squads.filter((s) => s.team_entry_id === entry.id)}
          confirm={confirm}
          onChange={load}
        />
      ))}

      {adding && entries.length > 0 && (
        <AddPlayerDrawer
          entries={entries}
          squads={squads}
          players={players}
          inEdition={new Set(registrations.map((r) => r.player_id))}
          taken={(entry) => {
            // Players already in another team this edition can't be picked again.
            const editionOf = (categoryId: string) => categories.find((c) => c.id === categoryId)?.edition_id;
            return new Set(
              registrations
                .filter((r) => r.team_id !== teamId && editionOf(r.category_id) === entry.edition_id)
                .map((r) => r.player_id),
            );
          }}
          onAdded={load}
          onClose={() => setAdding(false)}
        />
      )}

      {editing && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={() => !saving && closeEdit()}>
          <form onSubmit={saveTeam} onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-lg flex-col bg-paper shadow-xl" aria-label="Edit team">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="font-display text-2xl font-semibold">Edit team</h2>
              <button type="button" className="text-2xl leading-none text-muted" onClick={closeEdit} aria-label="Close">×</button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
              <div>
                <label htmlFor="et-name" className="mb-1 block text-sm font-medium">Name<span className="text-card-red"> *</span></label>
                <input id="et-name" className="field" required value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              </div>
              <div>
                <label htmlFor="et-short" className="mb-1 block text-sm font-medium">Short name</label>
                <input id="et-short" className="field" value={editing.short_name ?? ""} onChange={(e) => setEditing({ ...editing, short_name: e.target.value })} />
              </div>
              <div>
                <span className="mb-1 block text-sm font-medium">Logo</span>
                <ImageField value={editing.logo_url} folder="teams" maxSize={512} onChange={(url) => setEditing((t) => t && { ...t, logo_url: url })} />
              </div>
              <div>
                <label htmlFor="et-town" className="mb-1 block text-sm font-medium">Home town</label>
                <input id="et-town" className="field" value={editing.home_town ?? ""} onChange={(e) => setEditing({ ...editing, home_town: e.target.value })} />
              </div>
              <div>
                <label htmlFor="et-founded" className="mb-1 block text-sm font-medium">Founded (year)</label>
                <input id="et-founded" type="number" className="field" value={editing.founded ?? ""} onChange={(e) => setEditing({ ...editing, founded: e.target.value ? Number(e.target.value) : null })} />
              </div>
              <div>
                <label htmlFor="et-bio" className="mb-1 block text-sm font-medium">About the team</label>
                <textarea id="et-bio" className="field" rows={4} value={editing.bio ?? ""} onChange={(e) => setEditing({ ...editing, bio: e.target.value })} />
              </div>

              <fieldset className="space-y-3 border-t border-line pt-4">
                <legend className="float-left mb-3 w-full font-display text-xl font-semibold">Categories</legend>
                {entries.length === 0 && (
                  <p className="clear-both text-sm text-muted">
                    Not in a category of this edition yet.
                    {categories.length === 0 && " This edition has no categories: add one under Categories first."}
                  </p>
                )}
                {entries.map((en) => {
                  const d = entryDrafts[en.id] ?? { group_id: en.group_id, coach: en.coach ?? "" };
                  const setD = (patch: Partial<typeof d>) => setEntryDrafts((all) => ({ ...all, [en.id]: { ...d, ...patch } }));
                  const entryGroups = groups.filter((g) => g.category_id === en.category_id);
                  return (
                    <div key={en.id} className="clear-both rounded-lg border border-line bg-surface p-3">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="flex items-center gap-2 font-medium">
                          <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: en.badge_color }} />
                          {en.category_name}
                        </span>
                        <button type="button" className="text-sm text-card-red hover:underline" onClick={() => removeEntry(en)}>Remove</button>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="text-xs font-medium text-muted">
                          Group
                          <select className="field mt-1 text-ink" value={d.group_id ?? ""} disabled={entryGroups.length === 0} onChange={(e) => setD({ group_id: e.target.value || null })}>
                            <option value="">No group</option>
                            {entryGroups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                          </select>
                        </label>
                        <label className="text-xs font-medium text-muted">
                          Coach
                          <input className="field mt-1 text-ink" value={d.coach} onChange={(e) => setD({ coach: e.target.value })} />
                        </label>
                      </div>
                    </div>
                  );
                })}
                {openCategories.length > 0 && (
                  <div className="clear-both">
                    <span className="mb-1 block text-sm font-medium">Add to {entries.length ? "another" : "a"} category</span>
                    <div className="flex flex-wrap gap-2">
                      <select className="field min-w-40 flex-1" value={newCategory} onChange={(e) => { setNewCategory(e.target.value); setNewGroup(""); }} aria-label="Category">
                        <option value="">Choose category…</option>
                        {openCategories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                      </select>
                      {newCategory && groups.some((g) => g.category_id === newCategory) && (
                        <select className="field w-auto" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} aria-label="Group">
                          <option value="">No group</option>
                          {groups.filter((g) => g.category_id === newCategory).map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                        </select>
                      )}
                      <button type="button" className="btn btn-ghost" disabled={!newCategory} onClick={addCategory}>Add</button>
                    </div>
                  </div>
                )}
              </fieldset>
            </div>
            <div className="border-t border-line px-5 py-4">
              {formError && <p role="alert" className="mb-3 rounded-md border border-card-red px-3 py-2 text-sm text-card-red">{formError}</p>}
              <div className="flex items-center gap-2">
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
                <button type="button" className="btn btn-ghost" onClick={closeEdit} disabled={saving}>Cancel</button>
                <button type="button" className="btn btn-danger ml-auto" onClick={deleteTeam} disabled={saving}>Delete team</button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/** One category the team plays in: its group, coach and squad. */
function SquadSection({
  entry, squad, confirm, onChange,
}: {
  entry: EntryView;
  squad: SquadView[];
  confirm: Confirm;
  onChange: () => void;
}) {
  const supabase = createClient();
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<SquadView | null>(null);

  const run = async (op: PromiseLike<{ error: { message?: string; code?: string } | null }>) => {
    setError(null);
    const { error } = await op;
    if (error) setError(error.code === "23505" ? "That shirt number is already taken in this squad." : errorText(error));
    onChange();
  };

  async function removePlayer(s: SquadView) {
    if (!(await confirm({ title: `Remove ${s.full_name} from this squad?`, message: "The player record is kept and can be added again.", confirmLabel: "Remove", danger: true }))) return;
    run(supabase.from("squad_entries").delete().eq("id", s.id));
  }

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-4 py-3">
        <h2 className="flex min-w-0 flex-1 items-center gap-2.5 self-center font-display text-2xl font-semibold">
          <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm" style={{ background: entry.badge_color }} />
          <span className="truncate">{entry.category_name}</span>
          <span className="whitespace-nowrap font-sans text-sm font-normal text-muted">{squad.length} {squad.length === 1 ? "player" : "players"}</span>
        </h2>
        <dl className="flex gap-6 text-sm">
          {(entry.group_name || entry.group_code) && (
            <div>
              <dt className="text-xs text-muted">Group</dt>
              <dd className="font-medium">{entry.group_name ?? `Group ${entry.group_code}`}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-muted">Coach</dt>
            <dd className="font-medium">{entry.coach ?? <span className="font-normal text-muted">Not set</span>}</dd>
          </div>
        </dl>
      </div>

      {error && <p role="alert" className="border-b border-card-red bg-paper px-4 py-2.5 text-sm text-card-red">{error}</p>}

      {squad.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">No players yet. Use &ldquo;Add player&rdquo; at the top of the page.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={`${TABLE_HEAD} text-left`}>
                <th scope="col" className="w-24 px-4 py-2.5 font-semibold">Shirt</th>
                <th scope="col" className="py-2.5 font-semibold">Player</th>
                <th scope="col" className="hidden px-2 py-2.5 font-semibold sm:table-cell">Position</th>
                <th scope="col" className="hidden w-20 px-2 py-2.5 text-center font-semibold sm:table-cell">Captain</th>
                <th scope="col" className="w-24 px-4 py-2.5 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {squad.map((s) => (
                <tr key={s.id} className={TABLE_STRIPE}>
                  <td className="px-4 py-2.5 font-display text-lg font-semibold tabular">{s.jersey_no ?? <span className="font-sans text-sm font-normal text-muted">-</span>}</td>
                  <td className="py-2.5 font-medium">
                    {s.full_name}
                    {/* On a phone the Captain column is hidden to leave the name its room. */}
                    {s.is_captain && <span className="ml-1.5 text-xs font-normal text-muted sm:hidden" title="Captain">(C)</span>}
                  </td>
                  <td className="hidden px-2 py-2.5 text-muted sm:table-cell">{s.position ? POSITION_LABEL[s.position] : ""}</td>
                  <td className="hidden px-2 py-2.5 text-center sm:table-cell">{s.is_captain ? "Yes" : ""}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1">
                      <button type="button" className="rounded-md p-1.5 text-muted hover:bg-paper hover:text-ink" title="Edit player" aria-label={`Edit ${s.full_name}`} onClick={() => { setError(null); setEdit(s); }}>
                        <Icon>{ICON_EDIT}</Icon>
                      </button>
                      <button type="button" className="rounded-md p-1.5 text-card-red hover:bg-paper" title="Remove from squad" aria-label={`Remove ${s.full_name} from this squad`} onClick={() => removePlayer(s)}>
                        <Icon>{ICON_DELETE}</Icon>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {edit && <EditPlayerDrawer squadEntry={edit} categoryName={entry.category_name} onSaved={() => { setEdit(null); onChange(); }} onClose={() => setEdit(null)} />}
    </section>
  );
}

const ICON_EDIT = <><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></>;
const ICON_DELETE = <><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /></>;
function Icon({ children }: { children: React.ReactNode }) {
  return <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}

/** Side panel for editing a player in a squad: the player's own details, and the shirt number and captaincy in this squad. */
function EditPlayerDrawer({
  squadEntry, categoryName, onSaved, onClose,
}: {
  squadEntry: SquadView;
  categoryName: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const supabase = createClient();
  const [name, setName] = useState(squadEntry.full_name);
  const [dob, setDob] = useState(squadEntry.dob ?? "");
  const [position, setPosition] = useState(squadEntry.position ?? "");
  const [jersey, setJersey] = useState(squadEntry.jersey_no?.toString() ?? "");
  const [captain, setCaptain] = useState(squadEntry.is_captain);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    // The squad first: a shirt number that is already taken stops the save before the player is changed.
    const squad = await supabase.from("squad_entries")
      .update({ jersey_no: jersey ? Number(jersey) : null, is_captain: captain }).eq("id", squadEntry.id);
    if (squad.error) {
      setBusy(false);
      return setError(squad.error.code === "23505" ? "That shirt number is already taken in this squad." : errorText(squad.error));
    }
    const player = await supabase.from("players")
      .update({ full_name: name.trim(), dob: dob || null, position: position || null }).eq("id", squadEntry.player_id);
    setBusy(false);
    if (player.error) return setError(errorText(player.error));
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={() => !busy && onClose()}>
      <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-lg flex-col bg-paper shadow-xl" aria-label="Edit player">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-display text-2xl font-semibold">Edit player</h2>
          <button type="button" className="text-2xl leading-none text-muted" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          <div>
            <label htmlFor="ep-name" className="mb-1 block text-sm font-medium">Full name<span className="text-card-red"> *</span></label>
            <input id="ep-name" className="field" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ep-dob" className="mb-1 block text-sm font-medium">Date of birth</label>
              <input id="ep-dob" type="date" className="field" value={dob} onChange={(e) => setDob(e.target.value)} />
            </div>
            <div>
              <label htmlFor="ep-pos" className="mb-1 block text-sm font-medium">Position</label>
              <select id="ep-pos" className="field" value={position} onChange={(e) => setPosition(e.target.value)}>
                <option value="">Not set</option>
                {Object.entries(POSITION_LABEL).map(([v, l]) => <option key={v} value={v}>{l} ({v})</option>)}
              </select>
            </div>
          </div>
          <fieldset className="space-y-4 border-t border-line pt-4">
            <legend className="float-left mb-1 w-full text-sm text-muted">In the {categoryName} squad</legend>
            <div className="clear-both">
              <label htmlFor="ep-shirt" className="mb-1 block text-sm font-medium">Shirt number</label>
              <input id="ep-shirt" type="number" min={0} className="field w-28" value={jersey} onChange={(e) => setJersey(e.target.value)} />
            </div>
            <label className="flex items-center gap-2.5 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-[var(--pitch)]" checked={captain} onChange={(e) => setCaptain(e.target.checked)} />
              <span className="font-medium">Captain</span>
            </label>
          </fieldset>
        </div>
        <div className="border-t border-line px-5 py-4">
          {error && <p role="alert" className="mb-3 rounded-md border border-card-red px-3 py-2 text-sm text-card-red">{error}</p>}
          <div className="flex items-center gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          </div>
        </div>
      </form>
    </div>
  );
}

/** Side panel for adding a new or existing player to one of the team's squads. */
function AddPlayerDrawer({
  entries, squads, players, inEdition, taken, onAdded, onClose,
}: {
  entries: EntryView[];
  squads: SquadView[];
  players: Player[];
  /** Players in any squad of the edition being viewed. */
  inEdition: Set<string>;
  taken: (entry: EntryView) => Set<string>;
  onAdded: () => void;
  onClose: () => void;
}) {
  const supabase = createClient();
  const [entryId, setEntryId] = useState(entries[0]!.id);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [name, setName] = useState("");
  const [dob, setDob] = useState("");
  const [position, setPosition] = useState("");
  const [existing, setExisting] = useState("");
  const [jersey, setJersey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [otherEditions, setOtherEditions] = useState(false);

  const entry = entries.find((e) => e.id === entryId) ?? entries[0]!;
  const inSquad = new Set(squads.filter((s) => s.team_entry_id === entry.id).map((s) => s.player_id));
  const elsewhere = taken(entry);
  const free = players.filter((p) => !inSquad.has(p.id) && !elsewhere.has(p.id));
  // A free player is in this team already (another category), in no team at all, or only in other editions.
  // The last group stays out of the list unless asked for, so one edition's players don't crowd another's.
  const past = free.filter((p) => !inEdition.has(p.id) && p.squad_entries.length > 0);
  const choices = [
    { label: "Already in this team", players: free.filter((p) => inEdition.has(p.id)) },
    { label: "Not in a team", players: free.filter((p) => !inEdition.has(p.id) && p.squad_entries.length === 0) },
    { label: "Other editions", players: otherEditions ? past : [] },
  ].filter((g) => g.players.length > 0);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const keepOpen = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "another";
    setBusy(true);
    setError(null);
    setAdded(null);
    let playerId = existing;
    let created = false;
    let label = players.find((p) => p.id === existing)?.full_name ?? "";
    if (mode === "new") {
      label = name.trim();
      const { data, error } = await supabase.from("players")
        .insert({ full_name: label, dob: dob || null, position: position || null }).select("id").single();
      if (error || !data) { setBusy(false); return setError(errorText(error)); }
      playerId = data.id;
      created = true;
    }
    const { error } = await supabase.from("squad_entries")
      .insert({ team_entry_id: entry.id, player_id: playerId, jersey_no: jersey ? Number(jersey) : null });
    if (error) {
      // Don't leave behind a player who couldn't join the squad (e.g. outside the age limit).
      if (created) await supabase.from("players").delete().eq("id", playerId);
      setBusy(false);
      return setError(error.code === "23505" ? "That shirt number is already taken in this squad, or the player is already in it." : errorText(error));
    }
    setBusy(false);
    onAdded();
    if (!keepOpen) return onClose();
    setName(""); setDob(""); setPosition(""); setExisting(""); setJersey("");
    setAdded(`${label} added to ${entry.category_name}.`);
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={() => !busy && onClose()}>
      <form onSubmit={add} onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-lg flex-col bg-paper shadow-xl" aria-label="Add player">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-display text-2xl font-semibold">Add player</h2>
          <button type="button" className="text-2xl leading-none text-muted" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {entries.length > 1 && (
            <div>
              <label htmlFor="ap-cat" className="mb-1 block text-sm font-medium">Category</label>
              <select id="ap-cat" className="field" value={entryId} onChange={(e) => { setEntryId(e.target.value); setExisting(""); }}>
                {entries.map((en) => <option key={en.id} value={en.id}>{en.category_name}</option>)}
              </select>
            </div>
          )}
          <div className="inline-flex rounded-lg border border-line p-0.5 text-sm">
            {(["new", "existing"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={mode === v} onClick={() => { setMode(v); setError(null); }}
                className={`rounded-md px-3 py-1.5 font-medium ${mode === v ? "bg-ink text-paper" : "text-muted"}`}>
                {v === "new" ? "New player" : "Existing player"}
              </button>
            ))}
          </div>
          {mode === "new" ? (
            <>
              <div>
                <label htmlFor="ap-name" className="mb-1 block text-sm font-medium">Full name<span className="text-card-red"> *</span></label>
                <input id="ap-name" className="field" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ap-dob" className="mb-1 block text-sm font-medium">Date of birth</label>
                  <input id="ap-dob" type="date" className="field" value={dob} onChange={(e) => setDob(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="ap-pos" className="mb-1 block text-sm font-medium">Position</label>
                  <select id="ap-pos" className="field" value={position} onChange={(e) => setPosition(e.target.value)}>
                    <option value="">Not set</option>
                    {Object.entries(POSITION_LABEL).map(([v, l]) => <option key={v} value={v}>{l} ({v})</option>)}
                  </select>
                </div>
              </div>
              <p className="-mt-2 text-xs text-muted">Date of birth is needed to check age limits.</p>
            </>
          ) : (
            <div>
              <label htmlFor="ap-player" className="mb-1 block text-sm font-medium">Player<span className="text-card-red"> *</span></label>
              <select id="ap-player" className="field" required value={existing} onChange={(e) => setExisting(e.target.value)}>
                <option value="">{choices.length ? "Choose player…" : "No players to choose from"}</option>
                {choices.map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.players.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.dob ? ` (${p.dob.slice(0, 4)})` : ""}</option>)}
                  </optgroup>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted">Players already in another team in this edition are not listed.</p>
              {past.length > 0 && (
                <label className="mt-3 flex items-center gap-2.5 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-[var(--pitch)]" checked={otherEditions}
                    onChange={(e) => { setOtherEditions(e.target.checked); if (past.some((p) => p.id === existing)) setExisting(""); }} />
                  <span>Also list players from other editions ({past.length})</span>
                </label>
              )}
            </div>
          )}
          <div>
            <label htmlFor="ap-shirt" className="mb-1 block text-sm font-medium">Shirt number</label>
            <input id="ap-shirt" type="number" min={0} className="field w-28" value={jersey} onChange={(e) => setJersey(e.target.value)} />
          </div>
        </div>
        <div className="border-t border-line px-5 py-4">
          {error && <p role="alert" className="mb-3 rounded-md border border-card-red px-3 py-2 text-sm text-card-red">{error}</p>}
          {added && <p role="status" className="mb-3 text-sm text-win">{added}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" value="close" className="btn btn-primary" disabled={busy}>{busy ? "Adding…" : "Add player"}</button>
            <button type="submit" value="another" className="btn btn-ghost" disabled={busy}>Add and add another</button>
            <button type="button" className="btn btn-ghost ml-auto" onClick={onClose} disabled={busy}>Close</button>
          </div>
        </div>
      </form>
    </div>
  );
}
