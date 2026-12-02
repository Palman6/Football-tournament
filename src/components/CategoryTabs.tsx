import Link from "next/link";
import type { Category } from "@/lib/types";

export function CategoryTabs({
  categories,
  activeId,
  basePath,
  params = {},
  allLabel,
}: {
  categories: Category[];
  activeId: string | null;
  basePath: string;
  params?: Record<string, string | undefined>;
  /** When set, adds an "all categories" tab first. */
  allLabel?: string;
}) {
  const href = (cat?: string) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => v && q.set(k, v));
    if (cat) q.set("cat", cat);
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const tabs = [
    ...(allLabel ? [{ id: null as string | null, label: allLabel, color: "var(--muted)" }] : []),
    ...categories.map((c) => ({ id: c.id as string | null, label: c.name, color: c.badge_color })),
  ];
  if (tabs.length <= 1) return null;

  return (
    <nav aria-label="Category" className="scroll-strip -mx-4 px-4">
      <ul className="flex gap-2 py-1">
        {tabs.map((t) => {
          const active = t.id === activeId;
          return (
            <li key={t.id ?? "all"}>
              <Link
                href={href(t.id ?? undefined)}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium ${
                  active ? "border-ink bg-ink text-paper" : "border-line bg-surface text-ink hover:border-muted"
                }`}
              >
                <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: t.color }} />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
