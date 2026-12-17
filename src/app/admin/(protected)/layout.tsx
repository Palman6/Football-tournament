import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { AdminNav, SignOutButton } from "@/components/admin/AdminNav";
import { getEditions, getSelectedEdition, siteName } from "@/lib/data";
import { EditionSwitcher } from "@/components/EditionSwitcher";
import { Backdrop } from "@/components/Backdrop";
import { fmtDateRange } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/admin/login");
  const user = { id: auth.claims.sub, email: auth.claims.email };

  // Asked for together: the admin check, the edition being worked on, and the list for the switcher.
  const [{ data: admin }, edition, editions] = await Promise.all([
    supabase.from("admins").select("user_id").eq("user_id", user.id).maybeSingle(),
    getSelectedEdition().catch(() => null),
    getEditions().catch(() => []),
  ]);
  if (!admin) {
    return (
      <main className="mx-auto max-w-lg px-4 py-20">
        <Backdrop />
        <h1 className="font-display text-3xl font-bold">Not an admin yet</h1>
        <p className="mt-3">You&rsquo;re signed in as {user.email}, but this account can&rsquo;t change tournament data.</p>
        <p className="mt-3 text-sm text-muted">The site owner can add you by running this in the Supabase SQL Editor:</p>
        <pre className="mt-2 overflow-x-auto rounded-lg border border-line bg-surface p-3 text-xs">insert into public.admins (user_id) values (&apos;{user.id}&apos;);</pre>
        <SignOutButton className="btn btn-ghost mt-6" />
      </main>
    );
  }

  const title = edition?.name ?? siteName();

  return (
    <div className="min-h-screen">
      <Backdrop image={edition?.background_url} />
      <header className="sticky top-0 z-30 border-b-[3px] border-saffron bg-gradient-to-r from-pitch-deep via-pitch to-pitch-deep text-pitch-ink shadow-sm">
        <div className="px-4 sm:px-6 lg:px-10">
          <div className="flex items-center justify-between gap-3 pb-1.5 pt-3">
            {/* On a phone there is no room for the name and the edition picker side by side, and they say the
                same thing. So when the picker is shown, the name is kept for screen readers only. */}
            <Link href="/admin" className="flex min-w-11 items-center gap-3">
              {edition?.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={edition.logo_url} alt="" className="h-11 w-11 shrink-0 rounded-full bg-white object-contain ring-2 ring-saffron" />
              ) : (
                <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-saffron font-display text-lg font-bold text-saffron-ink">
                  {title.split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")}
                </span>
              )}
              <span className={`min-w-0 ${editions.length > 1 ? "sr-only sm:not-sr-only" : ""}`}>
                <span className="block truncate font-display text-xl font-bold leading-tight sm:text-2xl">{title}</span>
                <span className="block text-xs font-semibold uppercase tracking-widest text-saffron">Admin</span>
                {edition && (edition.venue || edition.start_date) && (
                  <span className="block truncate text-sm text-pitch-ink/70">
                    {[edition.venue, edition.start_date && fmtDateRange(edition.start_date, edition.end_date)].filter(Boolean).join(", ")}
                  </span>
                )}
              </span>
            </Link>
            <div className="flex min-w-0 items-center gap-2 text-sm sm:shrink-0">
              <EditionSwitcher editions={editions} selectedId={edition?.id ?? null} />
              <Link href="/" target="_blank" className="whitespace-nowrap rounded-full px-3 py-1.5 font-medium text-pitch-ink/80 hover:text-pitch-ink">View site</Link>
              <SignOutButton className="whitespace-nowrap rounded-full border border-pitch-ink/50 px-4 py-1.5 font-semibold hover:bg-pitch-ink hover:text-pitch-deep" />
            </div>
          </div>
          <AdminNav />
        </div>
      </header>
      <main className="px-4 pb-16 pt-6 sm:px-6 lg:px-10">{children}</main>
    </div>
  );
}
