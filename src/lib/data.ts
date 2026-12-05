import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "./supabase/server";
import { EDITION_COOKIE, resolveEdition } from "./edition";
import type { Edition, MatchEventView, MatchView } from "./types";

/**
 * Public site: always the edition marked current (never the admin's header choice).
 * The header and the page both ask for it, so the answer is kept for the length of one page view.
 */
const getCurrent = cache(async () => resolveEdition(await createClient()));
export const getCurrentEdition = async (): Promise<Edition | null> => (await getCurrent())?.edition ?? null;

/** Admin: the edition picked in the admin header (or by default the one marked current), with its categories. */
export const getSelected = cache(async () => {
  const supabase = await createClient();
  return resolveEdition(supabase, (await cookies()).get(EDITION_COOKIE)?.value);
});
export const getSelectedEdition = async (): Promise<Edition | null> => (await getSelected())?.edition ?? null;

/** All editions, newest first, for the admin header switcher. */
export async function getEditions(): Promise<Pick<Edition, "id" | "name">[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("editions").select("id,name").order("start_date", { ascending: false, nullsFirst: false });
  return (data as Pick<Edition, "id" | "name">[]) ?? [];
}

/** Current edition, its categories, and the category chosen with ?cat= (or the first). */
export async function getContext(cat?: string) {
  const found = await getCurrent();
  const edition = found?.edition ?? null;
  const categories = found?.categories ?? [];
  const category = categories.find((c) => c.id === cat) ?? categories[0] ?? null;
  return { edition, categories, category };
}

export const siteName = () => process.env.NEXT_PUBLIC_SITE_NAME || "Tournament Hub";

/** Goals and cards for the given matches, grouped by match id, in match order. */
export async function getEventsByMatch(matches: MatchView[]): Promise<Record<string, MatchEventView[]>> {
  const ids = matches.filter((m) => m.status === "live" || m.status === "half_time" || m.status === "finished").map((m) => m.id);
  if (!ids.length) return {};
  const supabase = await createClient();
  const { data } = await supabase
    .from("v_match_events").select("*").in("match_id", ids)
    .order("minute", { ascending: true, nullsFirst: false }).order("created_at");
  const out: Record<string, MatchEventView[]> = {};
  for (const e of (data as MatchEventView[]) ?? []) (out[e.match_id] ??= []).push(e);
  return out;
}
