// Which edition (tournament) is shown. Shared by server and browser code.
// The public site always shows the edition marked "current". In the admin, the header switcher can
// pick another one to work on; that choice is stored in a cookie and only the admin reads it.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Edition } from "./types";

export const EDITION_COOKIE = "edition";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The chosen edition if the cookie names one that exists, else the current one, else the most recent. */
export async function resolveEdition(supabase: SupabaseClient, cookieValue?: string | null): Promise<Edition | null> {
  if (cookieValue && UUID.test(cookieValue)) {
    const { data } = await supabase.from("editions").select("*").eq("id", cookieValue).maybeSingle();
    if (data) return data as Edition;
  }
  const { data } = await supabase.from("editions").select("*").eq("is_current", true).maybeSingle();
  if (data) return data as Edition;
  const { data: latest } = await supabase
    .from("editions").select("*").order("start_date", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  return (latest as Edition) ?? null;
}

/** Browser only: the edition being viewed and the ids of its categories, for scoping admin lists. */
export async function selectedEdition(supabase: SupabaseClient) {
  const cookie = document.cookie.split("; ").find((c) => c.startsWith(`${EDITION_COOKIE}=`))?.split("=")[1];
  const edition = await resolveEdition(supabase, cookie);
  if (!edition) return null;
  const { data } = await supabase.from("categories").select("id").eq("edition_id", edition.id);
  const categoryIds = ((data ?? []) as { id: string }[]).map((c) => c.id);
  return {
    id: edition.id,
    categoryIds,
    /** For .in("category_id", …): never empty, so an edition without categories matches nothing. */
    categoryFilter: categoryIds.length ? categoryIds : ["00000000-0000-0000-0000-000000000000"],
  };
}
export type EditionScope = NonNullable<Awaited<ReturnType<typeof selectedEdition>>>;
