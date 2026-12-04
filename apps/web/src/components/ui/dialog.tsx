'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** A modal on <dialog> (focus trap, Escape and inert background come free), for forms and pickers. */
/** `fill`: the dialog grows with its content up to the screen height, and then only its content scrolls (a chat): one scroll, never two. */
export function Dialog({ open, title, onClose, children, className, busy, fill }: { open: boolean; title: string; onClose: () => void; children: ReactNode; className?: string; busy?: boolean; fill?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const t = useT();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className={cn(
        'm-auto max-h-[88dvh] w-[min(94vw,480px)] glass rounded-2xl border p-0 text-foreground shadow-card backdrop:bg-black/40 backdrop:backdrop-blur-[2px] open:animate-enter',
        fill ? 'overflow-hidden open:flex open:flex-col' : 'overflow-y-auto',
        className,
      )}
    >
      {open && (
        <div className={cn('p-5 sm:p-6', fill && 'flex min-h-0 flex-auto flex-col')}>
          <div className={cn('mb-4 flex items-start justify-between gap-3', fill && 'shrink-0')}>
            <h2 id={titleId} className="text-lg font-semibold">
              {title}
            </h2>
            <button type="button" onClick={onClose} disabled={busy} aria-label={t.common.close} className="-m-1.5 grid size-9 place-items-center rounded-xl text-muted-foreground hover:bg-surface-2 hover:text-foreground">
              <X className="size-5" aria-hidden />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
