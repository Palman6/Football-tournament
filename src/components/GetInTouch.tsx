// The organiser's contact details, shown in the "Get in touch" box at the foot of the home page.
const CONTACT_EMAIL = "palmanghalley@gmail.com";

export function GetInTouch() {
  return (
    <section aria-labelledby="get-in-touch" className="rounded-xl border border-saffron/50 bg-[color-mix(in_srgb,var(--color-saffron)_12%,var(--color-surface))] px-5 py-5 shadow-sm">
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-saffron text-saffron-ink">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="m3 7 9 6 9-6" />
          </svg>
        </span>
        <h2 id="get-in-touch" className="font-display text-2xl font-semibold">Get in touch</h2>
      </div>
      <p className="mt-3 text-muted">
        Email <a href={`mailto:${CONTACT_EMAIL}`} className="break-all font-semibold text-pitch underline-offset-2 hover:underline dark:text-pitch-ink">{CONTACT_EMAIL}</a>.
      </p>
    </section>
  );
}
