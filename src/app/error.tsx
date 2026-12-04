"use client";

/** Shown instead of a blank page when a page fails to load (a dropped connection, say). */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="font-display text-4xl font-bold">This page didn&rsquo;t load</h1>
      <p className="mt-3 text-muted">Check your connection and try again.</p>
      <button type="button" className="btn btn-primary mt-6" onClick={reset}>Try again</button>
    </main>
  );
}
