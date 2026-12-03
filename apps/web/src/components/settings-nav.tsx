'use client';

import { useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Sticky jump links for the long settings page; the chip of the section in view is highlighted. */
export function SettingsNav() {
  const t = useT();
  const items: [id: string, label: string][] = [
    ['profile', t.settings.profile],
    ['plan', t.billing.navPlan],
    ['appearance', t.settings.appearance],
    ['preferences', t.settings.navLearning],
    ['automation', t.automation.title],
    ['reminders', t.settings.reminders],
    ['notifications', t.settings.notifTypes],
    ['password', t.settings.security],
    ['devices', t.settings.navDevices],
  ];
  const [active, setActive] = useState('profile');
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const ids = items.map(([id]) => id);
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-20% 0px -70% 0px' },
    );
    const observe = () => ids.forEach((id) => { const el = document.getElementById(id); if (el) obs.observe(el); });
    observe();
    // Sections that load their data later mount after this effect; observe them too.
    const timer = window.setTimeout(observe, 800);
    return () => { window.clearTimeout(timer); obs.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [active]);

  return (
    <nav aria-label={t.settings.sectionsNav} className="sticky top-14 z-20 -mx-4 mb-4 px-4 py-2 lg:top-0 lg:mx-0 lg:px-0">
      <ul ref={listRef} className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
        {items.map(([id, label]) => (
          <li key={id} className="shrink-0">
            <a
              href={`#${id}`}
              data-id={id}
              aria-current={active === id ? 'true' : undefined}
              onClick={() => setActive(id)}
              className={cn(
                'block rounded-full border px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:outline-none',
                active === id ? 'border-accent bg-accent-soft text-accent-soft-foreground' : 'glass text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
