'use client';

import { Maximize2, Sparkles } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { contextFromPath } from '@/lib/assistant';
import { useI18n } from '@/lib/i18n';

// Loaded on first open, so the button costs every page almost nothing.
const AssistantChat = dynamic(() => import('./assistant-chat').then((m) => m.AssistantChat), { ssr: false });

/**
 * The assistant on every app page (D-059): a floating button that opens the conversation in a
 * dialog, with the page the learner is on (an entry or a collection) as context.
 */
export function AssistantLauncher() {
  const pathname = usePathname();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const context = useMemo(() => contextFromPath(pathname), [pathname]);
  useEffect(() => setOpen(false), [pathname]);
  // The assistant page is the full-screen version; a review session needs the whole screen.
  if (pathname.startsWith('/assistant') || pathname.startsWith('/review')) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t.assistant.open}
        aria-haspopup="dialog"
        data-testid="assistant-launcher"
        className="glass fixed end-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-30 grid size-12 place-items-center rounded-full border bg-[var(--surface-strong)]! text-accent shadow-card transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:bottom-8 lg:end-8"
      >
        <Sparkles className="size-5" aria-hidden />
      </button>
      <Dialog open={open} fill title={t.assistant.dialogTitle} onClose={() => setOpen(false)} className="w-[min(96vw,560px)]">
        <div className="-mt-2 mb-2 flex shrink-0 justify-end">
          <Link href={conversationId ? `/assistant?c=${conversationId}` : '/assistant'} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            <Maximize2 className="size-4" aria-hidden /> {t.assistant.openFull}
          </Link>
        </div>
        <div className="flex min-h-0 flex-auto flex-col">
          <AssistantChat conversationId={conversationId} onConversation={setConversationId} context={context} />
        </div>
      </Dialog>
    </>
  );
}
