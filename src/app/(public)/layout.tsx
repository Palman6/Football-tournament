import Link from "next/link";
import { Backdrop } from "@/components/Backdrop";
import { PublicNav } from "@/components/PublicNav";
import { getCurrentEdition, siteName } from "@/lib/data";
import { fmtDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const [edition, { data: { user } }] = await Promise.all([
    getCurrentEdition().catch(() => null),
    supabase.auth.getUser(),
  ]);
  const title = edition?.name ?? siteName();
  return (
    <>
      <Backdrop image={edition?.background_url} />
      <header className="border-b-[3px] border-saffron bg-gradient-to-r from-pitch-deep via-pitch to-pitch-deep text-pitch-ink shadow-sm">
        <div className="px-4 sm:px-6 lg:px-10">
          <div className="flex items-center justify-between gap-4 pb-2 pt-4">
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
                <span className="block truncate font-display text-2xl font-bold leading-tight sm:text-3xl">{title}</span>
                {edition && (
                  <span className="block truncate text-sm text-pitch-ink/70">
                    {[edition.venue, edition.start_date && fmtDate(edition.start_date)].filter(Boolean).join(", ")}
                  </span>
                )}
              </span>
            </Link>
            <Link
              href={user ? "/admin" : "/admin/login"}
              className="shrink-0 whitespace-nowrap rounded-full border border-pitch-ink/50 px-4 py-1.5 text-sm font-semibold hover:bg-pitch-ink hover:text-pitch-deep"
            >
              {user ? "Admin" : "Sign in"}
            </Link>
          </div>
          <PublicNav />
        </div>
      </header>
      <main className="px-4 pb-16 pt-6 sm:px-6 lg:px-10">{children}</main>
    </>
  );
}
