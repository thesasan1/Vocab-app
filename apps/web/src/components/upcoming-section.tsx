'use client';

import type { LucideIcon } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Card } from '@/components/ui/card';
import { useT } from '@/lib/i18n';

type Section = 'practice' | 'assistant' | 'analytics' | 'notifications';

/**
 * Honest state for a section whose screens arrive in a later roadmap phase.
 * Says what the section will do; never pretends to have data.
 */
export function UpcomingSection({ Icon, section }: { Icon: LucideIcon; section: Section }) {
  const t = useT();
  const s = t.upcoming[section];
  const title = t.nav[section];
  return (
    <>
      <PageHeader title={title} description={s.subtitle} />
      <Card className="flex flex-col items-center px-6 py-14 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent-soft-foreground">
          <Icon className="size-6" aria-hidden />
        </span>
        <h2 className="mt-4 text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t.upcoming.body}</p>
        <ul className="mt-6 space-y-2 text-start text-sm text-muted-foreground">
          {s.points.map((p) => (
            <li key={p} className="flex gap-2">
              <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
              {p}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
