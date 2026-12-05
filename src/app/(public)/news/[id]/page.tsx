import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { fmtDate, NEWS_TYPES } from "@/lib/format";
import type { NewsItem } from "@/lib/types";

type Photo = { id: string; url: string; caption: string | null };

// Asked for twice per page view (browser tab title, then the page), fetched once.
const getNews = cache(async (id: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("news").select("*").eq("id", id).maybeSingle();
  return data as NewsItem | null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const n = await getNews((await params).id);
  return { title: n?.title ?? "News", description: n?.summary ?? undefined };
}

export default async function NewsArticle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [n, { data }] = await Promise.all([
    getNews(id),
    supabase.from("news_photos").select("id,url,caption").eq("news_id", id).order("sort_order"),
  ]);
  if (!n) notFound();
  const photos = (data as Photo[]) ?? [];

  return (
    <article className="mx-auto max-w-3xl">
      <Link href="/news" className="text-sm font-medium text-muted hover:text-ink">News</Link>
      <p className="mt-4 text-sm text-muted">{NEWS_TYPES[n.type]}, {fmtDate(n.published_at)}</p>
      <h1 className="mt-1 font-display text-4xl font-bold leading-[1.05] sm:text-5xl">{n.title}</h1>
      {n.summary && <p className="mt-3 text-lg text-muted">{n.summary}</p>}
      {n.cover_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={n.cover_url} alt="" className="mt-6 w-full rounded-xl object-cover" />
      )}
      {n.body && (
        <div className="mt-6 max-w-prose space-y-4 text-[17px] leading-relaxed">
          {n.body.split(/\n{2,}/).map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
        </div>
      )}
      {n.match_id && (
        <p className="mt-6"><Link href={`/matches/${n.match_id}`} className="font-medium text-pitch underline underline-offset-4 dark:text-saffron">View the match</Link></p>
      )}
      {photos.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 font-display text-2xl font-semibold">Photos</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((p) => (
              <figure key={p.id}>
                <a href={p.url} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={p.caption ?? ""} className="aspect-square w-full rounded-lg object-cover" loading="lazy" />
                </a>
                {p.caption && <figcaption className="mt-1 text-xs text-muted">{p.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
