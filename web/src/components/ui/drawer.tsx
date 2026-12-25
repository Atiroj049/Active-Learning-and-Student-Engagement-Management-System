"use client";

import { useEffect, useId, useRef } from "react";

// Side drawer on a native modal <dialog>: focus stays inside, Esc closes, focus goes back to the button that opened it
export function Drawer({ open, onClose, title, sub, children }: { open: boolean; onClose: () => void; title: string; sub?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (open && !ref.current!.open) ref.current!.showModal();
    else if (!open) ref.current!.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby={titleId}
      className="fixed inset-y-3 left-auto right-3 m-0 h-auto max-h-none w-[min(26rem,calc(100vw-1.5rem))] rounded-[20px] bg-card p-5 text-card-foreground shadow-[0_12px_40px_#0f172a33] backdrop:bg-[#0f172a]/40 open:animate-[drawer-in_.25s_ease-out]">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="ปิด" className="grid size-9 place-items-center rounded-full hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">✕</button>
      </div>
      {open && children}
    </dialog>
  );
}
