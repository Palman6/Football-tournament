import Link from "next/link";

/** The look every table shares, on the public site and in the admin: a rounded card with a coloured heading row. */
export const TABLE_BOX = "relative overflow-x-auto rounded-xl border border-line bg-surface shadow-sm";
export const TABLE_HEAD = "bg-pitch text-xs uppercase tracking-wide text-pitch-ink";
/** Every second row is tinted, so a long row is easy to follow across. */
export const TABLE_STRIPE = "even:bg-paper";

export function PageTitle({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="font-display text-4xl font-bold leading-none sm:text-5xl">{children}</h1>
      {sub && <p className="mt-2 text-muted">{sub}</p>}
    </div>
  );
}

export function SectionHeading({ children, href, linkText }: { children: React.ReactNode; href?: string; linkText?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-4">
      <h2 className="font-display text-2xl font-semibold">{children}</h2>
      {href && (
        <Link href={href} className="text-sm font-medium text-pitch underline-offset-4 hover:underline dark:text-saffron">
          {linkText ?? "See all"}
        </Link>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line bg-surface/60 px-5 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <p className="mt-1 text-sm text-muted">{children}</p>}
    </div>
  );
}
