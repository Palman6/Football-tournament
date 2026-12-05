"use client";

import { useState } from "react";

/** A row of buttons that swap which leaderboard is shown, so every one is a tap away instead of a scroll away. */
export function StatTabs({ tabs }: { tabs: { id: string; label: string; title: string; content: React.ReactNode }[] }) {
  const [active, setActive] = useState(tabs[0]!.id);
  const current = tabs.find((t) => t.id === active) ?? tabs[0]!;
  return (
    <section>
      <div role="tablist" aria-label="Statistic" className="scroll-strip -mx-4 mb-4 flex gap-2 px-4 sm:mx-0 sm:px-0">
        {tabs.map((t) => {
          const on = t.id === current.id;
          return (
            <button
              key={t.id}
              role="tab"
              id={`stat-tab-${t.id}`}
              aria-selected={on}
              aria-controls="stat-panel"
              onClick={() => setActive(t.id)}
              className={`shrink-0 whitespace-nowrap rounded-lg border px-3 py-2 text-sm font-semibold ${
                on ? "border-pitch bg-pitch text-pitch-ink" : "border-line bg-surface text-muted hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id="stat-panel" aria-labelledby={`stat-tab-${current.id}`}>
        <h2 className="mb-3 font-display text-2xl font-semibold">{current.title}</h2>
        {current.content}
      </div>
    </section>
  );
}
