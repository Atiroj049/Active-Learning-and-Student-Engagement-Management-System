"use client";

import { useEffect, useId, useRef } from "react";

// Native <dialog>: the browser keeps focus inside, closes on Esc and gives focus back
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (open) ref.current!.showModal();
    else ref.current!.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby={titleId}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border bg-card p-5 text-card-foreground shadow-lg backdrop:bg-black/50">
      <h2 id={titleId} className="mb-3 text-lg font-semibold">{title}</h2>
      {open && children}
    </dialog>
  );
}
