"use client";

import { useState } from "react";
import { PAGE_SIZE } from "@/lib/stats";

/** "1–10 of 30" with Previous and Next. Hidden when everything fits on one page. */
export function Pager({ page, total, busy, onPage }: { page: number; total: number; busy?: boolean; onPage: (p: number) => void }) {
  if (total <= PAGE_SIZE) return null;
  const last = Math.ceil(total / PAGE_SIZE) - 1;
  const from = page * PAGE_SIZE + 1;
  return (
    <nav aria-label="Pages" className="mt-3 flex items-center justify-between gap-3">
      <button type="button" className="btn btn-ghost px-3 py-1.5 text-sm" disabled={busy || page === 0} onClick={() => onPage(page - 1)}>Previous</button>
      <span className="text-sm text-muted tabular">{from}–{Math.min(from + PAGE_SIZE - 1, total)} of {total}</span>
      <button type="button" className="btn btn-ghost px-3 py-1.5 text-sm" disabled={busy || page === last} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  );
}

/**
 * Shows a list ten at a time. `resetKey` names what the list is of (its search text, filter and so on):
 * when that changes the list starts again from its first page. If rows disappear (a delete), the page
 * shown is pulled back to the last one that still exists.
 */
export function usePaged<T>(items: T[], resetKey: string) {
  const [state, setState] = useState({ page: 0, key: resetKey });
  const last = Math.max(0, Math.ceil(items.length / PAGE_SIZE) - 1);
  const page = state.key === resetKey ? Math.min(state.page, last) : 0;
  return {
    page,
    shown: items.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE),
    setPage: (p: number) => setState({ page: p, key: resetKey }),
  };
}
