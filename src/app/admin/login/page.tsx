import Link from "next/link";
import type { Metadata } from "next";
import { getCurrentEdition, siteName } from "@/lib/data";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage() {
  const edition = await getCurrentEdition().catch(() => null);
  const title = edition?.name ?? siteName();
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-pitch-deep via-pitch to-pitch-deep px-4 py-10">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border-t-4 border-saffron bg-paper shadow-2xl">
        <div className="px-6 pb-6 pt-7">
          <div className="flex flex-col items-center text-center">
            {edition?.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={edition.logo_url} alt="" className="h-20 w-20 rounded-full bg-white object-contain ring-2 ring-saffron" />
            ) : (
              <span aria-hidden className="flex h-20 w-20 items-center justify-center rounded-full bg-saffron font-display text-3xl font-bold text-saffron-ink">
                {title.split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")}
              </span>
            )}
            <h1 className="mt-3 font-display text-3xl font-bold leading-tight">{title}</h1>
            <p className="mt-1 text-xs font-semibold uppercase tracking-widest text-pitch dark:text-saffron">Admin sign in</p>
            <p className="mt-2 text-sm text-muted">For tournament organisers only.</p>
          </div>
          <LoginForm />
        </div>
        <div className="border-t border-line px-6 py-3 text-center text-sm">
          <Link href="/" className="font-medium text-muted hover:text-ink">‹ Back to the site</Link>
        </div>
      </div>
    </main>
  );
}
