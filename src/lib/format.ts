// All times are shown in the tournament's time zone, whatever the visitor's device says.
export const TZ = "Asia/Thimphu";
export const TZ_OFFSET = "+06:00"; // Bhutan has no daylight saving time

const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const longDayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const dateFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const isoDayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** Shown wherever a match has no date yet. */
export const TBD = "TBD";
export const DATE_TBD = "Date TBD";
/** In links (?day=tbd) and day tabs: the matches that have no date yet. */
export const TBD_DAY = "tbd";

// A match can be saved without a date, so the kick-off helpers accept "no date" and say so.
export const fmtTime = (iso: string | null) => (iso ? timeFmt.format(new Date(iso)) : TBD);
export const fmtDay = (iso: string | null) => (iso ? dayFmt.format(new Date(iso)) : DATE_TBD);
export const fmtLongDay = (iso: string | null) => (iso ? longDayFmt.format(new Date(iso)) : DATE_TBD);
/** "Sat 5 Dec · 10:00 AM", or "Date TBD". */
export const fmtKickoff = (iso: string | null) => (iso ? `${fmtDay(iso)} · ${fmtTime(iso)}` : DATE_TBD);
export const fmtDate = (iso: string) => dateFmt.format(new Date(iso));
/** "23–27 Dec 2026", or one date when there is no end date (or it is the same day). */
export const fmtDateRange = (start: string, end?: string | null) =>
  end && end !== start ? dateFmt.formatRange(new Date(start), new Date(end)) : fmtDate(start);

/** YYYY-MM-DD in tournament time */
export const localDay = (d: Date | string = new Date()) => isoDayFmt.format(typeof d === "string" ? new Date(d) : d);

/** "2027-03-14" (a match_day) -> "Sun 14 Mar" */
export const fmtMatchDay = (day: string) => dayFmt.format(new Date(`${day}T12:00:00${TZ_OFFSET}`));

/** ISO timestamp -> value for <input type="datetime-local"> in tournament time */
export function toLocalInput(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 6 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
}

/** <input type="datetime-local"> value -> ISO timestamp */
export function fromLocalInput(value: string) {
  return value ? new Date(`${value}:00${TZ_OFFSET}`).toISOString() : null;
}

export function ageOn(dob: string | null, on: Date = new Date()) {
  if (!dob) return null;
  const b = new Date(dob);
  let age = on.getFullYear() - b.getFullYear();
  const m = on.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && on.getDate() < b.getDate())) age--;
  return age;
}

/** Playing time of a match, e.g. "40 min (2 × 20)". */
export const matchLength = (m: { half_length_minutes: number }) =>
  `${m.half_length_minutes * 2} min (2 × ${m.half_length_minutes})`;

export function relativeMinutes(iso: string | null, now = Date.now()) {
  if (!iso) return "";
  const mins = Math.round((new Date(iso).getTime() - now) / 60000);
  if (mins <= 0) return "due now";
  if (mins < 60) return `in ${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `in ${h} h ${m} min` : `in ${h} h`;
}

/** "1st leg" / "2nd leg" for a match that is one of two between the same teams; nothing otherwise. */
export const legLabel = (m: { leg?: number | null }) =>
  m.leg ? `${m.leg}${["th", "st", "nd", "rd"][m.leg] ?? "th"} leg` : null;

export const STAGE_LABEL: Record<string, string> = {
  group: "Group stage",
  round_of_16: "Round of 16",
  quarter_final: "Quarter-final",
  semi_final: "Semi-final",
  third_place: "Third place",
  final: "Final",
};

/** Every position a player can have, in the order they are listed and squads are sorted (back to front).
    The database accepts exactly these codes (players.position in supabase/schema.sql). */
export const POSITION_LABEL: Record<string, string> = {
  GK: "Goalkeeper",
  DF: "Defender",
  CB: "Centre back",
  LB: "Left back",
  RB: "Right back",
  MF: "Midfielder",
  DMF: "Defensive midfielder",
  CMF: "Central midfielder",
  LMF: "Left midfielder",
  RMF: "Right midfielder",
  AMF: "Attacking midfielder",
  FW: "Forward",
  LWF: "Left wing forward",
  RWF: "Right wing forward",
  SS: "Second striker",
  CF: "Centre forward",
};

export const NEWS_TYPES: Record<string, string> = {
  announcement: "Announcements",
  match_report: "Match reports",
  result: "Results",
  team_news: "Team news",
};
