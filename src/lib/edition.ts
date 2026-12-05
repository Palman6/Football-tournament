// Which edition (tournament) is shown. Shared by server and browser code.
// The public site always shows the edition marked "current". In the admin, the header switcher can
// pick another one to work on; that choice is stored in a cookie and only the admin reads it.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category, Edition } from "./types";

export const EDITION_COOKIE = "edition";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type EditionWithCategories = { edition: Edition; categories: Category[] };

/**
 * The chosen edition if the cookie names one that exists, else the current one, else the most recent.
 * Its categories come back in the same request, in display order, so nobody has to ask for them separately.
 */
export async function resolveEdition(supabase: SupabaseClient, cookieValue?: string | null): Promise<EditionWithCategories | null> {
  const editions = () =>
    supabase.from("editions").select("*, categories(*)").order("sort_order", { referencedTable: "categories" });
  const split = (row: unknown): EditionWithCategories => {
    const { categories, ...edition } = row as Edition & { categories: Category[] | null };
    return { edition: edition as Edition, categories: categories ?? [] };
  };
  if (cookieValue && UUID.test(cookieValue)) {
    const { data } = await editions().eq("id", cookieValue).maybeSingle();
    if (data) return split(data);
  }
  const { data } = await editions().eq("is_current", true).maybeSingle();
  if (data) return split(data);
  const { data: latest } = await editions().order("start_date", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  return latest ? split(latest) : null;
}

/** Browser only: the edition being viewed and the ids of its categories, for scoping admin lists. */
export async function selectedEdition(supabase: SupabaseClient) {
  const cookie = document.cookie.split("; ").find((c) => c.startsWith(`${EDITION_COOKIE}=`))?.split("=")[1];
  const found = await resolveEdition(supabase, cookie);
  if (!found) return null;
  const categoryIds = found.categories.map((c) => c.id);
  return {
    id: found.edition.id,
    categoryIds,
    /** For .in("category_id", …): never empty, so an edition without categories matches nothing. */
    categoryFilter: categoryIds.length ? categoryIds : ["00000000-0000-0000-0000-000000000000"],
  };
}
export type EditionScope = NonNullable<Awaited<ReturnType<typeof selectedEdition>>>;
