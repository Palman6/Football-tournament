"use client";

import { EDITION_COOKIE } from "@/lib/edition";

/** Admin header control for choosing which edition (tournament) to work on. Hidden when there is only one. */
export function EditionSwitcher({ editions, selectedId }: { editions: { id: string; name: string }[]; selectedId: string | null }) {
  if (editions.length < 2) return null;
  return (
    <label className="flex min-w-0 items-center gap-2 text-sm">
      <span className="hidden text-pitch-ink/70 sm:inline">Edition</span>
      <select
        aria-label="Edition"
        value={selectedId ?? ""}
        onChange={(e) => {
          document.cookie = `${EDITION_COOKIE}=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
          // Reload without the query string: ?cat= and ?day= belong to the edition being left.
          window.location.assign(window.location.pathname);
        }}
        // The browser's own arrow sits hard against the rounded edge, so it is replaced by one drawn with room around it.
        className="min-w-0 max-w-40 appearance-none truncate rounded-full border border-pitch-ink/50 bg-pitch-deep bg-[length:0.9rem] bg-[position:right_0.8rem_center] bg-no-repeat py-1.5 pl-4 pr-9 font-semibold text-pitch-ink sm:max-w-64"
        style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23f3f0fa' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")` }}
      >
        {editions.map((ed) => <option key={ed.id} value={ed.id}>{ed.name}</option>)}
      </select>
    </label>
  );
}
