"use client";

/** Pill buttons for filtering a list, styled like the category tabs on the public site. */
export function FilterPills({
  options,
  value,
  onChange,
  allLabel,
  label,
  colors = {},
}: {
  options: { id: string; label: string }[];
  /** Selected option id, or "" for all. */
  value: string;
  onChange: (id: string) => void;
  allLabel: string;
  /** Accessible name, e.g. "Filter by category". */
  label: string;
  /** Optional dot colour per option id. */
  colors?: Record<string, string>;
}) {
  if (!options.length) return null;
  const pills = [{ id: "", label: allLabel }, ...options];
  return (
    <div role="group" aria-label={label} className="scroll-strip -mx-4 px-4">
      <div className="flex gap-2 py-1">
        {pills.map((p) => {
          const active = p.id === value;
          return (
            <button
              key={p.id || "all"}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(p.id)}
              className={`flex items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium ${
                active ? "border-ink bg-ink text-paper" : "border-line bg-surface text-ink hover:border-muted"
              }`}
            >
              {(p.id ? colors[p.id] : Object.keys(colors).length > 0) && (
                <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: p.id ? colors[p.id] : "var(--muted)" }} />
              )}
              {p.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
