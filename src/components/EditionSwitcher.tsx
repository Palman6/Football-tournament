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
        className="min-w-0 max-w-40 truncate rounded-full border border-pitch-ink/50 bg-pitch-deep px-3 py-1.5 font-semibold text-pitch-ink sm:max-w-64"
      >
        {editions.map((ed) => <option key={ed.id} value={ed.id}>{ed.name}</option>)}
      </select>
    </label>
  );
}
