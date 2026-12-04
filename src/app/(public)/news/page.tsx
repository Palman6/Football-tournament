import Link from "next/link";
import type { Metadata } from "next";
import { getCurrentEdition } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { fmtDate, NEWS_TYPES } from "@/lib/format";
import type { NewsItem } from "@/lib/types";
import { Empty, PageTitle } from "@/components/ui";

export const metadata: Metadata = { title: "News" };

export default async function NewsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const sp = await searchParams;
  const edition = await getCurrentEdition();
  const supabase = await createClient();
  let q = supabase.from("news").select("*").order("published_at", { ascending: false });
  if (edition) q = q.or(`edition_id.eq.${edition.id},edition_id.is.null`);
  if (sp.type && NEWS_TYPES[sp.type]) q = q.eq("type", sp.type);
  const { data } = await q;
  const news = (data as NewsItem[]) ?? [];
  const [lead, ...rest] = news;

  return (
    <div>
      <PageTitle>News</PageTitle>
      <nav aria-label="News type" className="mb-6">
        <ul className="flex flex-wrap gap-2">
          {[["", "All"], ...Object.entries(NEWS_TYPES)].map(([k, label]) => {
            const active = (sp.type ?? "") === k;
            return (
              <li key={k}>
                <Link href={k ? `/news?type=${k}` : "/news"} aria-current={active ? "page" : undefined}
                  className={`block whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium ${
                    active ? "border-ink bg-ink text-paper" : "border-line bg-surface"}`}>
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {!lead ? (
        <Empty title="No news here yet" />
      ) : (
        <div className="space-y-8">
          <Link href={`/news/${lead.id}`} className="group grid gap-5 md:grid-cols-[3fr_2fr] md:items-center">
            {lead.cover_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={lead.cover_url} alt="" className="aspect-[16/10] w-full rounded-xl object-cover" />
            ) : (
              <div aria-hidden className="hidden aspect-[16/10] rounded-xl bg-pitch md:block" />
            )}
            <div>
              <p className="text-sm text-muted">{NEWS_TYPES[lead.type]}, {fmtDate(lead.published_at)}</p>
              <h2 className="mt-1 font-display text-3xl font-bold leading-tight group-hover:underline sm:text-4xl">{lead.title}</h2>
              {lead.summary && <p className="mt-2 text-muted">{lead.summary}</p>}
            </div>
          </Link>

          {rest.length > 0 && (
            <ul className="divide-y divide-line border-t border-line">
              {rest.map((n) => (
                <li key={n.id}>
                  <Link href={`/news/${n.id}`} className="group flex gap-4 py-4">
                    {n.cover_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={n.cover_url} alt="" loading="lazy" decoding="async" className="h-20 w-28 shrink-0 rounded-lg object-cover" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs text-muted">{NEWS_TYPES[n.type]}, {fmtDate(n.published_at)}</p>
                      <h3 className="font-display text-xl font-semibold leading-tight group-hover:underline">{n.title}</h3>
                      {n.summary && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{n.summary}</p>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
