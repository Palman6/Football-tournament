// Describes every table the admin panel can edit. The generic CrudManager reads this.
import { POSITION_LABEL } from "@/lib/format";

export type FieldType = "text" | "textarea" | "number" | "date" | "datetime" | "select" | "ref" | "checkbox" | "image" | "color";

export interface Field {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  help?: string;
  /** Shorter column heading for the list (default: label). */
  listLabel?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  /** For type "ref": where to load dropdown options from. */
  ref?: {
    from: string;          // table or view
    label?: string;        // column used as the option label (default "label")
    value?: string;        // column saved as the field's value (default "id")
    parentKey?: string;    // column on the option row used for dependsOn filtering
    dependsOn?: string;    // form field whose value must match parentKey
    requireParent?: boolean; // keep the dropdown empty until dependsOn is chosen
    orderBy?: string;
    /**
     * A second narrowing, on top of dependsOn. While form field `when.field` equals `when.equals`, only options
     * whose `key` column matches form field `dependsOn` are offered; if that field is empty but has choices,
     * the dropdown waits for it. (A group-stage match offers only the teams of its group.)
     */
    within?: { key: string; dependsOn: string; when: { field: string; equals: string } };
  };
  /** Shown in the list when the field is empty (a match with no date yet: "TBD"). */
  emptyText?: string;
  /** Shown in the list when the ref is empty (e.g. a knockout placeholder). */
  fallback?: string;
  /** Prefill with the current edition's id when creating. */
  defaultCurrentEdition?: boolean;
  default?: string | number | boolean;
  rows?: number;
  maxImageSize?: number;   // px, for type "image"
  /** For type "image": "jpeg" always saves a JPEG (right for photos). By default PNGs stay PNG, to keep a logo's transparency. */
  imageFormat?: "jpeg";
}

export interface Resource {
  key: string;
  title: string;
  singular: string;
  table: string;
  description?: string;
  orderBy: { column: string; ascending?: boolean }[];
  fields: Field[];
  listColumns: string[];
  /** Show the list as preview cards instead of a table. Each value names the field that fills that part of a card. */
  cards?: { image: string; title: string; summary: string; badge: string; date: string; published: string };
  /** Rows where this checkbox column is ticked stand out in the list, with the badge next to the first column. */
  highlight?: { column: string; badge: string };
  /** A ref field to offer as a filter above the list. */
  filter?: string;
  rowLinks?: { label: string; href: (row: Record<string, unknown>) => string }[];
  /**
   * For a table with no category column (players): how its rows belong to an edition, through other tables.
   * The list then shows only the rows of the edition being viewed. Rows linked to nothing, in any edition,
   * get their own pill so they can still be found.
   */
  editionLink?: {
    /** Embedded tables that lead to a category, inner-joined so only linked rows come back. */
    embed: string;
    /** The category column inside that embed. */
    categoryColumn: string;
    /** The embedded table that is empty for a row linked to nothing. */
    table: string;
    /** Label of the pill that lists rows linked to nothing, and the line explaining them. */
    unlinkedLabel: string;
    unlinkedHelp: string;
    /** Shown when the edition has no rows yet. */
    emptyText: string;
  };
  /** List columns worked out from the row instead of read from one field. Name them in listColumns. */
  computed?: Record<string, { label: string; text: (row: Record<string, unknown>) => string }>;
}

/** Team names from a player row's embedded squads (see players.editionLink), each once. */
function teamNames(row: Record<string, unknown>) {
  const squads = (row.squad_entries ?? []) as { team_entries?: { team?: { name?: string } | null } | null }[];
  return [...new Set(squads.map((s) => s.team_entries?.team?.name).filter(Boolean))].join(", ");
}

const POSITIONS = Object.entries(POSITION_LABEL).map(([value, label]) => ({ value, label: `${label} (${value})` }));

export const STAGES = [
  { value: "group", label: "Group stage" },
  { value: "round_of_16", label: "Round of 16" },
  { value: "quarter_final", label: "Quarter-final" },
  { value: "semi_final", label: "Semi-final" },
  { value: "third_place", label: "Third place" },
  { value: "final", label: "Final" },
];

export const STATUSES = [
  { value: "scheduled", label: "Scheduled" },
  { value: "delayed", label: "Delayed" },
  { value: "live", label: "Live" },
  { value: "half_time", label: "Half-time" },
  { value: "finished", label: "Finished" },
  { value: "postponed", label: "Postponed" },
];

// The plain category name: the edition is already named in the header, and only its categories are offered.
const categoryRef: Field["ref"] = { from: "categories", label: "name", orderBy: "sort_order" };
const entryRef: Field["ref"] = { from: "v_entry_options", parentKey: "category_id", dependsOn: "category_id" };
/** The two sides of a match: teams of the chosen category and, for a group-stage match, of the chosen group only. */
const matchEntryRef: Field["ref"] = {
  from: "v_entries", label: "name", parentKey: "category_id", dependsOn: "category_id",
  within: { key: "group_id", dependsOn: "group_id", when: { field: "stage", equals: "group" } },
};

export const RESOURCES: Record<string, Resource> = {
  editions: {
    key: "editions",
    title: "Editions",
    singular: "edition",
    table: "editions",
    highlight: { column: "is_current", badge: "Current" },
    orderBy: [{ column: "start_date", ascending: false }],
    fields: [
      { name: "name", label: "Name", type: "text", required: true, placeholder: "Spring Cup 2027" },
      { name: "logo_url", label: "Tournament logo", type: "image", maxImageSize: 512, help: "Shown in the header of the public site." },
      { name: "background_url", label: "Background image", type: "image", maxImageSize: 1920, imageFormat: "jpeg",
        help: "Optional. A photo shown faintly behind every page in place of the site's default picture. A wide landscape photo works best." },
      { name: "venue", label: "Ground", type: "text" },
      { name: "start_date", label: "First day", type: "date", help: "Veterans age limits are checked on this date." },
      { name: "end_date", label: "Last day", type: "date" },
      { name: "is_current", label: "Show this edition on the public site", listLabel: "On public site", type: "checkbox" },
    ],
    listColumns: ["logo_url", "name", "start_date", "venue", "is_current"],
  },
  categories: {
    key: "categories",
    title: "Categories",
    singular: "category",
    table: "categories",
    orderBy: [{ column: "sort_order" }],
    fields: [
      { name: "edition_id", label: "Edition", type: "ref", required: true, ref: { from: "editions", label: "name" }, defaultCurrentEdition: true },
      { name: "name", label: "Name", type: "text", required: true, placeholder: "Veterans 30+" },
      { name: "short_name", label: "Short name", type: "text", placeholder: "Vets 30+" },
      { name: "gender", label: "Gender", type: "select", default: "open",
        options: [{ value: "open", label: "Open" }, { value: "men", label: "Men" }, { value: "women", label: "Women" }] },
      { name: "min_age", label: "Minimum age", type: "number", help: "Leave empty for no limit." },
      { name: "max_age", label: "Maximum age", type: "number" },
      { name: "half_length_minutes", label: "Minutes per half", type: "number", default: 20, required: true },
      { name: "break_minutes", label: "Half-time break (minutes)", type: "number", default: 5, required: true },
      { name: "badge_color", label: "Colour", type: "color", default: "#0E4D3B" },
      { name: "sort_order", label: "Order", type: "number", default: 0 },
    ],
    listColumns: ["name", "edition_id", "min_age", "half_length_minutes", "badge_color"],
  },
  groups: {
    key: "groups",
    title: "Groups",
    singular: "group",
    table: "groups",
    orderBy: [{ column: "code" }],
    filter: "category_id",
    fields: [
      { name: "category_id", label: "Category", type: "ref", required: true, ref: categoryRef },
      { name: "code", label: "Letter", type: "text", required: true, placeholder: "A", help: "Used in knockout placeholders like A1, B2." },
      { name: "name", label: "Name", type: "text", placeholder: "Group A" },
    ],
    // The letter stays in the form (knockout placeholders use it) but not in the list: the name says it already.
    computed: { group: { label: "Group", text: (r) => String(r.name || `Group ${r.code}`) } },
    listColumns: ["group", "category_id"],
  },
  players: {
    key: "players",
    title: "Players",
    singular: "player",
    table: "players",
    orderBy: [{ column: "full_name" }],
    fields: [
      { name: "full_name", label: "Full name", type: "text", required: true },
      { name: "dob", label: "Date of birth", type: "date", help: "Needed to check age limits." },
      { name: "position", label: "Position", type: "select", options: POSITIONS },
      { name: "photo_url", label: "Photo", type: "image", maxImageSize: 800 },
      { name: "bio", label: "About the player", type: "textarea" },
    ],
    listColumns: ["photo_url", "full_name", "team", "position", "dob"],
    // A player is in an edition when a squad of one of its categories lists them.
    editionLink: {
      embed: "squad_entries!inner(team_entries!inner(category_id,team:teams(name)))",
      categoryColumn: "squad_entries.team_entries.category_id",
      table: "squad_entries",
      unlinkedLabel: "Not in a team",
      unlinkedHelp: "These players are in no team's squad, in any edition. To put one in a team, open the team and choose Add player, then Existing player.",
      emptyText: "No players in this edition yet. Open a team under Teams to add its players.",
    },
    computed: { team: { label: "Team", text: teamNames } },
  },
  matches: {
    key: "matches",
    title: "Matches",
    singular: "match",
    table: "matches",
    orderBy: [{ column: "planned_kickoff_at" }],
    filter: "category_id",
    fields: [
      { name: "category_id", label: "Category", type: "ref", required: true, ref: categoryRef },
      { name: "planned_kickoff_at", label: "Kick-off", type: "datetime", emptyText: "TBD",
        help: "Leave empty if the date is not decided yet. The match is then shown as TBD." },
      { name: "half_minutes", label: "Minutes per half", type: "number",
        help: "Only if this match is shorter or longer than usual. Leave empty to use the category\u2019s match length." },
      { name: "stage", label: "Stage", type: "select", options: STAGES, default: "group" },
      { name: "group_id", label: "Group", type: "ref", ref: { from: "v_group_options", parentKey: "category_id", dependsOn: "category_id" },
        help: "For a group-stage match, choose the group first: only its teams can then be picked." },
      { name: "code", label: "Match code", type: "text", placeholder: "SF1", help: "Needed for knockouts that feed later rounds." },
      { name: "home_entry_id", label: "Home team", type: "ref", ref: matchEntryRef, fallback: "home_placeholder" },
      { name: "away_entry_id", label: "Away team", type: "ref", ref: matchEntryRef, fallback: "away_placeholder" },
      { name: "home_placeholder", label: "Home placeholder", type: "text", placeholder: "A1",
        help: "For knockouts, leave the team empty and use a placeholder: A1 (1st in Group A), P2 (2nd overall), W:SF1 (winner of SF1)." },
      { name: "away_placeholder", label: "Away placeholder", type: "text", placeholder: "B2" },
      { name: "status", label: "Status", type: "select", options: STATUSES, default: "scheduled" },
      { name: "home_penalties", label: "Home penalties", type: "number", help: "Only for a knockout decided on penalties." },
      { name: "away_penalties", label: "Away penalties", type: "number" },
      { name: "referee", label: "Referee", type: "text" },
      { name: "notes", label: "Public note", type: "textarea", rows: 2, help: "Shown on the match page, e.g. \u201cKick-off delayed by rain.\u201d" },
    ],
    listColumns: ["planned_kickoff_at", "category_id", "home_entry_id", "away_entry_id", "status"],
    rowLinks: [{ label: "Live control", href: (r) => `/admin/live/${r.id}` }],
  },
  news: {
    key: "news",
    title: "News",
    singular: "article",
    table: "news",
    orderBy: [{ column: "published_at", ascending: false }],
    fields: [
      { name: "title", label: "Headline", type: "text", required: true },
      { name: "type", label: "Type", type: "select", default: "announcement", options: [
        { value: "announcement", label: "Announcement" }, { value: "match_report", label: "Match report" },
        { value: "result", label: "Result" }, { value: "team_news", label: "Team news" }] },
      { name: "summary", label: "Summary", type: "textarea", rows: 2, help: "One or two sentences shown in lists." },
      { name: "body", label: "Article", type: "textarea", rows: 12, help: "Leave a blank line between paragraphs." },
      { name: "cover_url", label: "Cover photo", type: "image", maxImageSize: 1600 },
      { name: "edition_id", label: "Edition", type: "ref", ref: { from: "editions", label: "name" }, defaultCurrentEdition: true },
      { name: "category_id", label: "Category (optional)", type: "ref", ref: categoryRef },
      // v_entries, not teams, so that only teams entered in the edition being viewed are offered.
      { name: "team_id", label: "Team (optional)", type: "ref", ref: { from: "v_entries", value: "team_id", label: "name" } },
      { name: "match_id", label: "Match (optional)", type: "ref", ref: { from: "v_match_options", orderBy: "planned_kickoff_at" }, help: "Links a match report to its match." },
      { name: "is_published", label: "Published", type: "checkbox", default: true },
      { name: "published_at", label: "Publish date", type: "datetime" },
    ],
    listColumns: ["title", "type", "published_at", "is_published"],
    cards: { image: "cover_url", title: "title", summary: "summary", badge: "type", date: "published_at", published: "is_published" },
  },
  awards: {
    key: "awards",
    title: "Awards",
    singular: "award",
    table: "awards",
    orderBy: [{ column: "title" }],
    filter: "category_id",
    fields: [
      { name: "category_id", label: "Category", type: "ref", required: true, ref: categoryRef },
      { name: "title", label: "Award", type: "text", required: true, default: "Player of the Tournament" },
      { name: "team_entry_id", label: "Team", type: "ref", required: true, ref: entryRef },
      { name: "player_id", label: "Player", type: "ref", help: "Only players in the chosen team's squad are listed.",
        ref: { from: "v_squads", value: "player_id", label: "full_name", parentKey: "team_entry_id", dependsOn: "team_entry_id", requireParent: true } },
      { name: "note", label: "Note", type: "text", placeholder: "5 goals, 3 assists" },
    ],
    listColumns: ["title", "player_id", "team_entry_id", "category_id"],
  },
};

export const ADMIN_NAV = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/schedule", label: "Schedule" },
  { href: "/admin/matches", label: "Matches" },
  { href: "/admin/standings", label: "Standings" },
  { href: "/admin/teams", label: "Teams" },
  { href: "/admin/players", label: "Players" },
  { href: "/admin/news", label: "News" },
  { href: "/admin/awards", label: "Awards" },
  { href: "/admin/categories", label: "Categories" },
  { href: "/admin/groups", label: "Groups" },
  { href: "/admin/editions", label: "Editions" },
];
