"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { selectedEdition, type EditionScope } from "@/lib/edition";
import { RESOURCES, STAGES, type Field } from "@/lib/admin/resources";
import { PAGE_SIZE } from "@/lib/stats";
import { fmtDate, fmtDay, fmtKickoff, fmtTime, fromLocalInput, toLocalInput } from "@/lib/format";
import { ImageField, removeMedia } from "./ImageField";
import { useConfirm } from "./ConfirmDialog";
import { FilterPills } from "./FilterPills";
import { Pager, usePaged } from "@/components/Pager";
import { TABLE_BOX, TABLE_HEAD, TABLE_STRIPE } from "@/components/ui";
import { TeamBadge } from "@/components/TeamBadge";

type Row = Record<string, unknown> & { id: string };
type Option = { id: string; label: string; parent?: string | null; within?: string | null };
/** A team entered in a category, with the group it is in now (groups form only). */
type Entry = { id: string; name: string; logo_url: string | null; category_id: string; group_id: string | null; group_code: string | null };

/** Tables and views whose rows belong to a category, and so to one edition. */
const SCOPED_BY_CATEGORY = ["groups", "matches", "awards", "v_group_options", "v_entry_options", "v_match_options", "v_squads", "v_entries"];

/** Filter value for the pill that lists rows linked to nothing (see Resource.editionLink). */
const UNLINKED = "unlinked";
/** Matches no row: used where an edition has no categories to filter by. */
const NO_ID = "00000000-0000-0000-0000-000000000000";

/** How to bring a database that is older than the code up to date. */
const UPGRADE_STEPS = "Open the file supabase/upgrade.sql, copy everything in it, paste it into the Supabase SQL Editor and press Run.";

export function errorText(e: { message?: string; code?: string } | null) {
  if (!e) return null;
  // A form field has no column in the database yet: the database is older than the code.
  if (e.code === "PGRST204" || e.code === "42703") {
    return `The database needs a one-time update before this can be saved. ${UPGRADE_STEPS} Then save again. (${e.message})`;
  }
  // An empty kick-off date on a database that still insists on one.
  if (e.code === "23502" && /planned_kickoff_at/.test(e.message ?? "")) {
    return `The database needs a one-time update before a match can be saved without a date. ${UPGRADE_STEPS} Or choose a date.`;
  }
  if (e.code === "23505") return "That already exists. Names, shirt numbers and match codes must be unique.";
  if (e.code === "23503") return "This is still used elsewhere. Remove the linked items first.";
  if (e.code === "42501") return "Your account is not allowed to change data. Ask the site owner to add you as an admin.";
  return e.message ?? "Something went wrong.";
}

export function CrudManager({ resourceKey }: { resourceKey: string }) {
  const [confirm, confirmDialog] = useConfirm();
  const router = useRouter();
  const res = RESOURCES[resourceKey]!;
  const supabase = createClient();
  const [rows, setRows] = useState<Row[]>([]);
  const [options, setOptions] = useState<Record<string, Option[]>>({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // The edition chosen in the header. undefined = still loading, null = no edition exists yet.
  const [scope, setScope] = useState<EditionScope | null | undefined>(undefined);
  const currentEdition = scope?.id ?? null;
  const [categoryColors, setCategoryColors] = useState<Record<string, string>>({});
  // How many rows are linked to nothing (resources with editionLink only).
  const [unlinkedCount, setUnlinkedCount] = useState(0);
  // Groups form only: the edition's teams, and the ones ticked for the group being edited.
  const [entries, setEntries] = useState<Entry[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // Counts list requests, so a slow answer to an earlier one can't replace a newer list.
  const loadSeq = useRef(0);

  const refFields = useMemo(() => res.fields.filter((f) => f.type === "ref"), [res]);

  const loadOptions = useCallback(async () => {
    const entries = await Promise.all(
      refFields.map(async (f) => {
        const r = f.ref!;
        const labelCol = r.label ?? "label";
        const valueCol = r.value ?? "id";
        const cols = [valueCol, labelCol, r.parentKey, r.within?.key].filter(Boolean).join(",");
        let q = supabase.from(r.from).select(cols);
        // Only offer things from the edition being viewed. (The list of editions itself is never narrowed.)
        if (scope && r.from === "v_category_options") q = q.eq("edition_id", scope.id);
        if (scope && SCOPED_BY_CATEGORY.includes(r.from)) q = q.in("category_id", scope.categoryFilter);
        const { data } = await q.order(r.orderBy ?? labelCol).limit(2000);
        // A view can return the same option more than once (a team entered in two categories), so repeats are dropped.
        const seen = new Set<string>();
        const list = ((data ?? []) as unknown as Record<string, string>[])
          .map((d) => ({ id: d[valueCol]!, label: d[labelCol] ?? "", parent: r.parentKey ? d[r.parentKey] : null, within: r.within ? (d[r.within.key] ?? null) : null }))
          .filter((o) => {
            const key = `${o.id}|${o.parent ?? ""}`;
            return seen.has(key) ? false : !!seen.add(key);
          });
        return [f.name, list] as const;
      }),
    );
    setOptions(Object.fromEntries(entries));
  }, [refFields, supabase, scope]);

  const loadEntries = useCallback(async () => {
    if (res.key !== "groups") return;
    const { data } = await supabase.from("v_entries").select("id,name,logo_url,category_id,group_id,group_code")
      .in("category_id", scope?.categoryFilter ?? [NO_ID]).order("name").limit(1000);
    setEntries((data as unknown as Entry[]) ?? []);
  }, [res, supabase, scope]);

  const loadRows = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    const link = res.editionLink;
    const unlinked = !!link && filter === UNLINKED;
    let q = supabase.from(res.table).select(link ? `*,${unlinked ? `${link.table}(id)` : link.embed}` : "*");
    res.orderBy.forEach((o) => { q = q.order(o.column, { ascending: o.ascending ?? true, nullsFirst: false }); });
    if (res.filter && filter) q = q.eq(res.filter, filter);
    // Only list rows from the edition being viewed.
    if (scope && res.table === "categories") q = q.eq("edition_id", scope.id);
    if (scope && SCOPED_BY_CATEGORY.includes(res.table)) q = q.in("category_id", scope.categoryFilter);
    if (scope && res.table === "news") q = q.or(`edition_id.eq.${scope.id},edition_id.is.null`);
    if (link) q = unlinked ? q.is(link.table, null) : q.in(link.categoryColumn, scope?.categoryFilter ?? [NO_ID]);
    const [{ data }, loose] = await Promise.all([
      q.limit(1000),
      link ? supabase.from(res.table).select(`id,${link.table}(id)`, { count: "exact", head: true }).is(link.table, null) : null,
    ]);
    if (seq !== loadSeq.current) return;
    setUnlinkedCount(loose?.count ?? 0);
    // The last unlinked row is gone (deleted, or put in a team): go back to the edition's list.
    if (unlinked && loose && !loose.count) return setFilter("");
    setRows((data as unknown as Row[]) ?? []);
    setLoading(false);
  }, [res, filter, supabase, scope]);

  useEffect(() => { selectedEdition(supabase).then(setScope); }, [supabase]);
  useEffect(() => { if (scope !== undefined) loadOptions(); }, [loadOptions, scope]);
  useEffect(() => { if (scope !== undefined) loadRows(); }, [loadRows, scope]);
  useEffect(() => { if (scope !== undefined) loadEntries(); }, [loadEntries, scope]);
  useEffect(() => {
    supabase.from("categories").select("id,badge_color")
      .then(({ data }) => setCategoryColors(Object.fromEntries(((data ?? []) as { id: string; badge_color: string }[]).map((c) => [c.id, c.badge_color]))));
  }, [supabase]);

  const labelFor = (f: Field, value: unknown, row?: Row) => {
    if (value == null || value === "") return f.fallback && row?.[f.fallback] ? String(row[f.fallback]) : (f.emptyText ?? "");
    if (f.type === "ref") return options[f.name]?.find((o) => o.id === value)?.label ?? "…";
    if (f.type === "select") return f.options?.find((o) => o.value === value)?.label ?? String(value);
    if (f.type === "checkbox") return value ? "Yes" : "No";
    if (f.type === "datetime") return `${fmtDay(String(value))}, ${fmtTime(String(value))}`;
    if (f.type === "date") return fmtDate(String(value));
    return String(value);
  };

  const fieldsByName = Object.fromEntries(res.fields.map((f) => [f.name, f]));
  const computed = res.computed ?? {};
  /** The text a list column shows for a row: worked out from the row, or one field's label. */
  const cellText = (c: string, r: Row) => (computed[c] ? computed[c].text(r) : labelFor(fieldsByName[c]!, r[c], r));
  const visible = rows.filter((r) => {
    if (!search.trim()) return true;
    const s = search.trim().toLowerCase();
    return res.listColumns.some((c) => cellText(c, r).toLowerCase().includes(s));
  });
  const unlinkedView = !!res.editionLink && filter === UNLINKED;
  // Ten rows at a time. A new search or filter starts again from the first page.
  const paged = usePaged(visible, `${res.key}|${filter}|${search}`);

  const imageFields = res.fields.filter((f) => f.type === "image");
  const savedRow = () => rows.find((r) => r.id === editing?.id);

  /** Close the form without saving, deleting any image uploaded in it that was never saved. */
  function closeForm() {
    const saved = savedRow();
    if (editing) removeMedia(imageFields.map((f) => (editing[f.name] !== saved?.[f.name] ? editing[f.name] : null)));
    setEditing(null);
  }

  function startNew() {
    const values: Record<string, unknown> = {};
    res.fields.forEach((f) => {
      if (f.default !== undefined) values[f.name] = f.default;
      if (f.defaultCurrentEdition && currentEdition) values[f.name] = currentEdition;
    });
    if (res.filter && filter) values[res.filter] = filter;
    openForm(values);
  }

  function openForm(values: Record<string, unknown>) {
    setFormError(null);
    setPicked(new Set(values.id ? entries.filter((e) => e.group_id === values.id).map((e) => e.id) : []));
    setEditing(values);
  }

  /** Puts the ticked teams in the group and takes the unticked ones out of it. */
  async function saveGroupTeams(groupId: string, categoryId: unknown) {
    const ticked = (e: Entry) => picked.has(e.id) && e.category_id === categoryId;
    const add = entries.filter((e) => ticked(e) && e.group_id !== groupId).map((e) => e.id);
    const drop = entries.filter((e) => e.group_id === groupId && !ticked(e)).map((e) => e.id);
    for (const [ids, value] of [[add, groupId], [drop, null]] as const) {
      if (!ids.length) continue;
      const { error } = await supabase.from("team_entries").update({ group_id: value }).in("id", ids);
      if (error) return error;
    }
    return null;
  }

  /**
   * What a dropdown offers for the form as it stands. `waiting` names the field that has to be chosen first.
   */
  function choices(f: Field, form: Record<string, unknown> | null) {
    const r = f.ref;
    const parent = r?.dependsOn ? form?.[r.dependsOn] : undefined;
    if (r?.requireParent && !parent) return { waiting: r.dependsOn!, opts: [] as Option[] };
    let opts = (options[f.name] ?? []).filter((o) => !r?.dependsOn || !parent || o.parent === parent);
    const w = r?.within;
    if (w && form?.[w.when.field] === w.when.equals) {
      const chosen = form?.[w.dependsOn];
      if (chosen) opts = opts.filter((o) => o.within === chosen);
      // Nothing chosen yet: wait for it, unless there is nothing to choose (a category played without groups).
      else if (choices(fieldsByName[w.dependsOn]!, form).opts.length) return { waiting: w.dependsOn, opts: [] as Option[] };
    }
    return { waiting: null, opts };
  }

  /**
   * Matches only: a team can't play itself, and two teams meet once per stage unless the admin says the new
   * match is a second leg. Two is the most. Returns false when the save should stop.
   */
  async function matchPairAllowed() {
    const form = editing!;
    const [home, away] = [form.home_entry_id, form.away_entry_id] as (string | null | undefined)[];
    if (!home || !away) return true;
    if (home === away) {
      setFormError("Home team and away team are the same. Choose two different teams.");
      return false;
    }
    // An edit that leaves the pairing alone (a new kick-off time, a referee) is not asked again.
    const saved = savedRow();
    if (saved && ["category_id", "stage", "home_entry_id", "away_entry_id"].every((k) => saved[k] === form[k])) return true;

    let q = supabase.from("matches").select("id,planned_kickoff_at")
      .eq("category_id", form.category_id as string).eq("stage", (form.stage as string) || "group")
      .or(`and(home_entry_id.eq.${home},away_entry_id.eq.${away}),and(home_entry_id.eq.${away},away_entry_id.eq.${home})`)
      .order("planned_kickoff_at");
    if (form.id) q = q.neq("id", form.id as string);
    const { data, error } = await q;
    if (error) { setFormError(errorText(error)); return false; }
    const others = (data ?? []) as { planned_kickoff_at: string | null }[];
    if (!others.length) return true;

    const name = (id: string) => options.home_entry_id?.find((o) => o.id === id)?.label ?? "This team";
    const stage = STAGES.find((s) => s.value === ((form.stage as string) || "group"))?.label.toLowerCase();
    const when = others.map((o) => (o.planned_kickoff_at ? fmtKickoff(o.planned_kickoff_at) : "no date yet")).join(" and ");
    if (others.length >= 2) {
      setFormError(`${name(home)} and ${name(away)} already have two matches in the ${stage} (${when}). A third can't be added.`);
      return false;
    }
    return confirm({
      title: "These teams already play each other",
      message: `${name(home)} and ${name(away)} already have a ${stage} match (${when}). Save this one as a second match between them? The earlier of the two is shown as the 1st leg and the later as the 2nd leg.`,
      confirmLabel: "Save as second match",
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    // A team from outside the chosen group can reach here only on a match saved before this rule existed.
    for (const f of res.fields) {
      if (!f.ref?.within || !editing[f.name] || !options[f.name]) continue;
      const { waiting, opts } = choices(f, editing);
      const parentLabel = fieldsByName[f.ref.within.dependsOn]!.label.toLowerCase();
      if (waiting) return setFormError(`Choose the ${fieldsByName[waiting]!.label.toLowerCase()} first, then the teams.`);
      if (!opts.some((o) => o.id === editing[f.name])) {
        return setFormError(`${f.label}: this team is not in the chosen ${parentLabel}. Pick a team from the list, or change the ${parentLabel}.`);
      }
    }
    if (res.key === "matches" && !(await matchPairAllowed())) return;
    setSaving(true);
    setFormError(null);
    const payload: Record<string, unknown> = {};
    for (const f of res.fields) {
      let v = editing[f.name];
      if (v === "" || v === undefined) v = f.type === "checkbox" ? false : null;
      if (f.type === "number" && v !== null) v = Number(v);
      if (f.type === "datetime" && typeof v === "string" && !v.includes("Z") && !v.includes("+")) v = fromLocalInput(v);
      payload[f.name] = v;
    }

    // Only one edition can be current, so the other one is un-marked first. If the save then fails it is
    // marked again; otherwise the public site would be left with no current edition.
    let previousCurrent: string[] = [];
    if (res.key === "editions" && payload.is_current) {
      let q = supabase.from("editions").select("id").eq("is_current", true);
      if (editing.id) q = q.neq("id", editing.id as string);
      previousCurrent = (((await q).data ?? []) as { id: string }[]).map((r) => r.id);
      if (previousCurrent.length) await supabase.from("editions").update({ is_current: false }).in("id", previousCurrent);
    }

    // On create, leave empty fields out so database defaults (like publish date) apply.
    const creating = !editing.id;
    if (creating) Object.keys(payload).forEach((k) => payload[k] === null && delete payload[k]);

    // A database that has not had supabase/upgrade.sql run yet can lack a newer column (an edition's logo, say).
    // An empty value for such a column is left out, so everything else still saves; a real value still fails,
    // with the message that says how to update the database.
    const body = { ...payload };
    let error: { message?: string; code?: string } | null;
    let savedId = editing.id as string | undefined;
    for (;;) {
      if (creating && res.key === "groups") {
        // The new group's id is needed to put its teams in it.
        const made = await supabase.from(res.table).insert(body).select("id").single();
        error = made.error;
        savedId = (made.data as { id: string } | null)?.id;
      } else {
        ({ error } = creating
          ? await supabase.from(res.table).insert(body)
          : await supabase.from(res.table).update(body).eq("id", editing.id as string));
      }
      const missing = error?.code === "PGRST204" ? /'([^']+)' column/.exec(error.message ?? "")?.[1] : undefined;
      if (!missing || body[missing] !== null) break;
      delete body[missing];
    }
    if (error && previousCurrent.length) await supabase.from("editions").update({ is_current: true }).in("id", previousCurrent);
    if (!error && res.key === "groups" && savedId) {
      const teamsError = await saveGroupTeams(savedId, payload.category_id);
      if (teamsError) {
        // The group itself is saved, so the form now edits it: saving again only retries the teams.
        setSaving(false);
        setEditing({ ...editing, id: savedId });
        loadRows();
        loadEntries();
        return setFormError(`The group was saved, but its teams were not. ${errorText(teamsError)}`);
      }
    }
    setSaving(false);
    if (error) return setFormError(errorText(error));
    // The header shows the edition's name, logo and background, so redraw it.
    if (res.key === "editions") router.refresh();
    // The record now points at the new image, so the one it replaced can go.
    const saved = savedRow();
    if (saved) removeMedia(imageFields.map((f) => (saved[f.name] !== payload[f.name] ? saved[f.name] : null)));
    setEditing(null);
    // A new player is in no team yet, so show the list it has landed in. Changing the filter reloads the list.
    if (creating && res.editionLink && filter !== UNLINKED) setFilter(UNLINKED);
    else loadRows();
    loadOptions();
    loadEntries();
  }

  async function remove() {
    if (!editing?.id) return;
    if (!(await confirm({ title: `Delete this ${res.singular}?`, message: "This can't be undone.", confirmLabel: "Delete", danger: true }))) return;
    setSaving(true);
    const { error } = await supabase.from(res.table).delete().eq("id", editing.id as string);
    setSaving(false);
    if (error) return setFormError(errorText(error));
    removeMedia(imageFields.flatMap((f) => [editing[f.name], savedRow()?.[f.name]]));
    if (res.key === "editions") router.refresh();
    setEditing(null);
    loadRows();
    loadOptions();
    loadEntries();
  }

  const set = (name: string, value: unknown) =>
    setEditing((prev) => {
      const next = { ...prev, [name]: value };
      // Clear dependent dropdowns when their parent changes.
      // Fields are listed parent-first, so one pass also clears a dropdown whose parent was just cleared.
      const changed = new Set(prev?.[name] !== value ? [name] : []);
      res.fields.forEach((f) => {
        if (f.ref?.dependsOn && changed.has(f.ref.dependsOn)) { next[f.name] = null; changed.add(f.name); }
      });
      // A choice the form no longer offers (a team outside the group just picked) is cleared, not kept out of sight.
      res.fields.forEach((f) => {
        const w = f.ref?.within;
        if (!w || !next[f.name] || !(changed.has(w.dependsOn) || changed.has(w.when.field))) return;
        if (!choices(f, next).opts.some((o) => o.id === next[f.name])) next[f.name] = null;
      });
      return next;
    });

  function renderInput(f: Field) {
    const v = editing?.[f.name];
    const id = `f-${f.name}`;
    switch (f.type) {
      case "textarea":
        return <textarea id={id} className="field" rows={f.rows ?? 4} value={(v as string) ?? ""} required={f.required}
          onChange={(e) => set(f.name, e.target.value)} />;
      case "number":
        return <input id={id} type="number" className="field" value={(v as number | string) ?? ""} required={f.required}
          onChange={(e) => set(f.name, e.target.value)} />;
      case "date":
        return <input id={id} type="date" className="field" value={(v as string) ?? ""} required={f.required}
          onChange={(e) => set(f.name, e.target.value)} />;
      case "datetime": {
        const local = typeof v === "string" && (v.includes("Z") || v.includes("+")) ? toLocalInput(v) : ((v as string) ?? "");
        return <input id={id} type="datetime-local" className="field" value={local} required={f.required}
          onChange={(e) => set(f.name, e.target.value)} />;
      }
      case "checkbox":
        return (
          <label className="flex items-center gap-2.5">
            <input id={id} type="checkbox" className="h-5 w-5 accent-[var(--pitch)]" checked={!!v}
              onChange={(e) => set(f.name, e.target.checked)} />
            <span>{f.label}</span>
          </label>
        );
      case "color":
        return (
          <div className="flex items-center gap-3">
            <input id={id} type="color" className="h-10 w-14 rounded border border-line bg-surface" value={(v as string) || "#0E4D3B"}
              onChange={(e) => set(f.name, e.target.value)} />
            <span className="text-sm text-muted">{(v as string) || "#0E4D3B"}</span>
          </div>
        );
      case "image":
        return <ImageField value={(v as string) ?? null} folder={res.table} maxSize={f.maxImageSize} format={f.imageFormat}
          onChange={(url) => set(f.name, url)} />;
      case "select":
        return (
          <select id={id} className="field" value={(v as string) ?? ""} required={f.required} onChange={(e) => set(f.name, e.target.value)}>
            {!f.required && <option value="">None</option>}
            {f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        );
      case "ref": {
        const { waiting: waitingFor, opts } = choices(f, editing);
        const waiting = !!waitingFor;
        const parentLabel = fieldsByName[waitingFor ?? ""]?.label.toLowerCase();
        // A saved value that the list no longer offers (say, a team from another edition) gets its own option,
        // so it doesn't look like "None" while still being saved.
        const outside = !waiting && !!v && !!options[f.name] && !opts.some((o) => o.id === v);
        return (
          <select id={id} className="field" value={waiting ? "" : ((v as string) ?? "")} required={f.required} disabled={waiting} onChange={(e) => set(f.name, e.target.value)}>
            <option value="">{waiting ? `Choose the ${parentLabel} first` : f.required ? "Choose…" : "None"}</option>
            {outside && <option value={v as string}>Current choice (not in this list)</option>}
            {opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        );
      }
      default:
        return <input id={id} type="text" className="field" value={(v as string) ?? ""} required={f.required} placeholder={f.placeholder}
          onChange={(e) => set(f.name, e.target.value)} />;
    }
  }

  const filterField = res.filter ? fieldsByName[res.filter] : null;

  return (
    <div>
      {confirmDialog}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="font-display text-4xl font-bold">{res.title}</h1>
          {res.description && <p className="mt-1 text-sm text-muted">{res.description}</p>}
        </div>
        <button className="btn btn-primary" onClick={startNew}>Add {res.singular}</button>
      </div>

      <div className="mb-3 space-y-2">
        {filterField && (
          <FilterPills options={options[filterField.name] ?? []} value={filter} onChange={setFilter}
            allLabel={`All ${filterField.label.toLowerCase().replace(/y$/, "ie")}s`} label={`Filter by ${filterField.label}`}
            colors={filterField.ref?.from === "v_category_options" ? categoryColors : {}} />
        )}
        {res.editionLink && unlinkedCount > 0 && (
          <FilterPills options={[{ id: UNLINKED, label: `${res.editionLink.unlinkedLabel} (${unlinkedCount})` }]} value={filter} onChange={setFilter}
            allLabel="In this edition" label={`Show ${res.title.toLowerCase()}`} />
        )}
        {unlinkedView && <p className="max-w-2xl text-sm text-muted">{res.editionLink!.unlinkedHelp}</p>}
        <input className="field max-w-xs" type="search" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" />
      </div>

      {/* On a phone the table keeps a readable width and scrolls sideways inside its box, rather than squeezing every column. */}
      {res.cards ? (
        loading ? (
          <p className="rounded-xl border border-line bg-surface px-3 py-6 text-center text-sm text-muted">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface px-3 py-8 text-center text-sm text-muted">
            {rows.length ? "Nothing matches your search." : <>Nothing here yet. Use &ldquo;Add {res.singular}&rdquo; to create one.</>}
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {paged.shown.map((r) => {
              const k = res.cards!;
              const published = !!r[k.published];
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => openForm({ ...r })}
                    className={`flex h-full w-full flex-col overflow-hidden rounded-xl border border-line bg-surface text-left shadow-sm transition-shadow hover:shadow-md ${published ? "" : "opacity-70"}`}>
                    {r[k.image] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={String(r[k.image])} alt="" loading="lazy" decoding="async" className="aspect-[16/9] w-full object-cover" />
                    ) : (
                      <span aria-hidden className="flex aspect-[16/9] w-full items-center justify-center bg-pitch text-sm font-medium text-pitch-ink/70">No cover photo</span>
                    )}
                    <span className="flex flex-1 flex-col gap-2 p-4">
                      <span className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-full bg-pitch/10 px-2.5 py-0.5 font-semibold text-pitch dark:bg-saffron/15 dark:text-saffron">{labelFor(fieldsByName[k.badge]!, r[k.badge], r)}</span>
                        {published
                          ? <span className="rounded-full bg-win px-2.5 py-0.5 font-semibold text-paper">✓ Published</span>
                          : <span className="rounded-full border border-line px-2.5 py-0.5 font-semibold text-muted">Draft, hidden from the site</span>}
                      </span>
                      <span className="font-display text-xl font-semibold leading-snug">{String(r[k.title] ?? "")}</span>
                      {r[k.summary] ? <span className="line-clamp-3 text-sm text-muted">{String(r[k.summary])}</span> : null}
                      <span className="mt-auto flex items-center justify-between pt-1 text-xs text-muted">
                        <span>{labelFor(fieldsByName[k.date]!, r[k.date], r)}</span>
                        <span className="font-medium text-pitch dark:text-saffron">Edit</span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : (
      <div className={TABLE_BOX}>
        <table className="w-full min-w-[38rem] text-sm">
          <thead>
            <tr className={`${TABLE_HEAD} text-left`}>
              {res.listColumns.map((c) => (
                <th key={c} scope="col" className="px-3 py-3 font-semibold">{computed[c]?.label ?? fieldsByName[c]!.listLabel ?? fieldsByName[c]!.label}</th>
              ))}
              {res.rowLinks && <th className="px-3 py-3"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading ? (
              <tr><td colSpan={9} className="px-3 py-6 text-center text-muted">Loading…</td></tr>
            ) : visible.length === 0 ? (
              <tr><td colSpan={9} className="px-3 py-8 text-center text-muted">
                {rows.length
                  ? "Nothing matches your search."
                  : res.editionLink && !unlinkedView
                    ? res.editionLink.emptyText
                    : <>Nothing here yet. Use &ldquo;Add {res.singular}&rdquo; to create one.</>}
              </td></tr>
            ) : paged.shown.map((r) => {
              const highlighted = !!res.highlight && !!r[res.highlight.column];
              return (
              <tr key={r.id} className={`cursor-pointer hover:bg-pitch/10 dark:hover:bg-pitch/40 ${highlighted ? "bg-win/10 shadow-[inset_4px_0_0_var(--win)]" : TABLE_STRIPE}`} onClick={() => openForm({ ...r })}>
                {res.listColumns.map((c) => {
                  if (computed[c]) return <td key={c} className="px-3 py-2.5">{computed[c].text(r)}</td>;
                  const f = fieldsByName[c]!;
                  if (f.type === "image") {
                    return <td key={c} className="px-3 py-2">{r[c] ? <img src={String(r[c])} alt="" className="h-8 w-8 rounded object-cover" /> : null}</td>;
                  }
                  if (f.type === "color") {
                    return <td key={c} className="px-3 py-2"><span className="inline-block h-4 w-4 rounded-sm" style={{ background: String(r[c]) }} /></td>;
                  }
                  if (f.type === "checkbox") {
                    return (
                      <td key={c} className="px-3 py-2.5">
                        {r[c]
                          ? <span className="inline-flex items-center gap-1.5 rounded-full bg-win px-2.5 py-0.5 text-xs font-semibold text-paper">✓ Yes</span>
                          : <span className="text-muted">No</span>}
                      </td>
                    );
                  }
                  const label = labelFor(f, r[c], r);
                  const isFallback = f.fallback && (r[c] == null);
                  const first = c === res.listColumns[0];
                  return (
                    <td key={c} className={`px-3 py-2.5 ${f.type === "date" || f.type === "datetime" ? "whitespace-nowrap" : ""} ${isFallback ? "italic text-muted" : ""} ${highlighted && first ? "font-semibold" : ""}`}>
                      {label}
                      {highlighted && first && (
                        <span className="ml-2 rounded-full bg-saffron px-2 py-0.5 align-middle text-xs font-semibold text-saffron-ink">{res.highlight!.badge}</span>
                      )}
                    </td>
                  );
                })}
                {res.rowLinks && (
                  <td className="whitespace-nowrap px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                    {res.rowLinks.map((l) => (
                      <Link key={l.label} href={l.href(r)} className="font-medium text-pitch underline-offset-4 hover:underline dark:text-saffron">{l.label}</Link>
                    ))}
                  </td>
                )}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
      <Pager page={paged.page} total={visible.length} onPage={paged.setPage} />
      {visible.length <= PAGE_SIZE && <p className="mt-2 text-xs text-muted">{visible.length} shown</p>}

      {editing && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={() => !saving && closeForm()}>
          <form
            onSubmit={save}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-lg flex-col bg-paper shadow-xl"
            aria-label={editing.id ? `Edit ${res.singular}` : `Add ${res.singular}`}
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="font-display text-2xl font-semibold">{editing.id ? `Edit ${res.singular}` : `Add ${res.singular}`}</h2>
              <button type="button" className="text-2xl leading-none text-muted" onClick={closeForm} aria-label="Close">×</button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
              {res.fields.map((f) => {
                // Rows are read with every column, so a field no row has is a column the database lacks
                // (it is older than the code). Say how to add it, rather than offer an input that can't be saved.
                const noColumn = f.type !== "checkbox" && rows.length > 0 && !(f.name in rows[0]!);
                return (
                  <div key={f.name}>
                    {f.type !== "checkbox" && (
                      <label htmlFor={`f-${f.name}`} className="mb-1 block text-sm font-medium">
                        {f.label}{f.required && <span className="text-card-red"> *</span>}
                      </label>
                    )}
                    {noColumn
                      ? <p className="rounded-md border border-saffron px-3 py-2 text-sm">This needs a one-time database update first. {UPGRADE_STEPS} Then reload this page.</p>
                      : renderInput(f)}
                    {f.help && !noColumn && <p className="mt-1 text-xs text-muted">{f.help}</p>}
                  </div>
                );
              })}
              {res.key === "groups" && (() => {
                const inCategory = entries.filter((e) => e.category_id === editing.category_id);
                const count = inCategory.filter((e) => picked.has(e.id)).length;
                return (
                  <fieldset>
                    <legend className="mb-1 flex w-full items-baseline justify-between text-sm font-medium">
                      Teams in this group
                      {inCategory.length > 0 && <span className="text-xs font-normal text-muted">{count} of {inCategory.length} chosen</span>}
                    </legend>
                    {!editing.category_id ? <p className="text-sm text-muted">Choose a category first.</p>
                      : !inCategory.length ? <p className="text-sm text-muted">This category has no teams yet. Add them on the Teams page, then come back.</p>
                      : (
                        <>
                          <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-surface">
                            {inCategory.map((e) => {
                              const elsewhere = e.group_id && e.group_id !== editing.id;
                              return (
                                <li key={e.id}>
                                  <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-pitch/10 dark:hover:bg-pitch/40">
                                    <input type="checkbox" className="h-4 w-4 accent-[var(--pitch)]" checked={picked.has(e.id)}
                                      onChange={(ev) => setPicked((prev) => { const next = new Set(prev); if (ev.target.checked) next.add(e.id); else next.delete(e.id); return next; })} />
                                    <TeamBadge name={e.name} logo={e.logo_url} size="sm" />
                                    <span className="min-w-0 flex-1 truncate text-sm">{e.name}</span>
                                    <span className="shrink-0 text-xs text-muted">{elsewhere ? `now in ${e.group_code}` : e.group_id ? "" : "no group"}</span>
                                  </label>
                                </li>
                              );
                            })}
                          </ul>
                          <p className="mt-1 text-xs text-muted">Ticking a team that is in another group moves it here. Unticking one leaves it with no group.</p>
                        </>
                      )}
                  </fieldset>
                );
              })()}
            </div>
            <div className="border-t border-line px-5 py-4">
              {formError && <p role="alert" className="mb-3 rounded-md border border-card-red px-3 py-2 text-sm text-card-red">{formError}</p>}
              <div className="flex items-center gap-2">
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
                <button type="button" className="btn btn-ghost" onClick={closeForm} disabled={saving}>Cancel</button>
                {Boolean(editing.id) && <button type="button" className="btn btn-danger ml-auto" onClick={remove} disabled={saving}>Delete</button>}
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
