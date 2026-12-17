import Link from "next/link";
import { Backdrop } from "@/components/Backdrop";
import { PublicNav } from "@/components/PublicNav";
import { getCurrentEdition, siteName } from "@/lib/data";
import { fmtDateRange } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const [edition, { data: auth }] = await Promise.all([
    getCurrentEdition().catch(() => null),
    supabase.auth.getClaims(),
  ]);
  const user = auth?.claims;
  const title = edition?.name ?? siteName();
  return (
    <>
      <Backdrop image={edition?.background_url} />
      <header className="sticky top-0 z-30 border-b-[3px] border-saffron bg-gradient-to-r from-pitch-deep via-pitch to-pitch-deep text-pitch-ink shadow-sm">
        <div className="px-4 sm:px-6 lg:px-10">
          <div className="flex items-center justify-between gap-4 pb-3 pt-3 sm:pb-2 sm:pt-4">
            <Link href="/" className="flex min-w-0 items-center gap-3">
              {edition?.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={edition.logo_url} alt="" className="h-12 w-12 shrink-0 rounded-full bg-white object-contain ring-2 ring-saffron sm:h-14 sm:w-14" />
              ) : (
                <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-saffron font-display text-xl font-bold text-saffron-ink sm:h-14 sm:w-14">
                  {title.split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")}
                </span>
              )}
              <span className="min-w-0">
                {/* On a phone a long name wraps onto a second line instead of being cut short. */}
                <span className="line-clamp-3 font-display text-xl font-bold leading-[1.1] sm:line-clamp-none sm:block sm:truncate sm:text-3xl sm:leading-tight">{title}</span>
                {edition && (
                  <span className="block truncate text-sm text-pitch-ink/70">
                    {[edition.venue, edition.start_date && fmtDateRange(edition.start_date, edition.end_date)].filter(Boolean).join(", ")}
                  </span>
                )}
              </span>
            </Link>
            <Link
              href={user ? "/admin" : "/admin/login"}
              className="shrink-0 whitespace-nowrap rounded-full border border-pitch-ink/50 px-4 py-1.5 text-sm font-semibold hover:bg-pitch-ink hover:text-pitch-deep"
            >
              {user ? "Admin" : "Login"}
            </Link>
          </div>
          <PublicNav />
        </div>
      </header>
      <main className="px-4 pb-28 pt-6 sm:px-6 sm:pb-16 lg:px-10">{children}</main>
    </>
  );
}
