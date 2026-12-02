"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Options = { title: string; message?: string; confirmLabel?: string; danger?: boolean };

/**
 * In-page replacement for window.confirm().
 * const [confirm, confirmDialog] = useConfirm();  render {confirmDialog} once, then
 * if (!(await confirm({ title: "Delete?" }))) return;
 */
export function useConfirm() {
  const [options, setOptions] = useState<Options | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const ref = useRef<HTMLDialogElement>(null);

  const confirm = useCallback((o: Options) => {
    resolver.current?.(false);
    setOptions(o);
    return new Promise<boolean>((resolve) => { resolver.current = resolve; });
  }, []);

  const close = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOptions(null);
  };

  useEffect(() => {
    if (options && ref.current && !ref.current.open) ref.current.showModal();
  }, [options]);

  const dialog = options && (
    <dialog
      ref={ref}
      aria-labelledby="confirm-title"
      onCancel={(e) => { e.preventDefault(); close(false); }}
      onClick={(e) => { if (e.target === e.currentTarget) close(false); }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/50"
    >
      <div className="p-5">
        <h2 id="confirm-title" className="font-display text-2xl font-semibold leading-tight">{options.title}</h2>
        {options.message && <p className="mt-2 text-sm text-muted">{options.message}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => close(false)}>Cancel</button>
          <button type="button" autoFocus className={`btn ${options.danger ? "btn-danger" : "btn-accent"}`} onClick={() => close(true)}>
            {options.confirmLabel ?? "Confirm"}
          </button>
        </div>
      </div>
    </dialog>
  );

  return [confirm, dialog] as const;
}
