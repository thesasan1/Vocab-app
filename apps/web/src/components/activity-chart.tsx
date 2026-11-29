'use client';

import { useI18n } from '@/lib/i18n';
import type { Activity } from '@/lib/analytics';

/**
 * Stacked daily bars (remembered / difficult / forgotten) as plain SVG.
 * The SVG is decorative for screen readers; an equivalent table follows it.
 */
export function ActivityChart({ data }: { data: Activity['days'] }) {
  const { t, fmt, dir } = useI18n();
  const max = Math.max(1, ...data.map((d) => d.remembered + d.difficult + d.forgotten));
  const total = data.reduce((n, d) => n + d.remembered + d.difficult + d.forgotten, 0);
  const W = 600;
  const H = 140;
  const gap = 3;
  const bw = (W - gap * (data.length - 1)) / data.length;
  const ordered = dir === 'rtl' ? [...data].reverse() : data;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full" role="img" aria-label={t.stats.activityLabel(total)} preserveAspectRatio="none">
        {ordered.map((d, i) => {
          const x = i * (bw + gap);
          let y = H;
          const parts: [number, string][] = [
            [d.remembered, 'var(--success)'],
            [d.difficult, 'var(--warning)'],
            [d.forgotten, 'var(--danger)'],
          ];
          return (
            <g key={d.date}>
              <rect x={x} y={0} width={bw} height={H} rx={3} fill="var(--surface-2)" />
              {parts.map(([v, color], k) => {
                if (!v) return null;
                const h = (v / max) * H;
                y -= h;
                return <rect key={k} x={x} y={y} width={bw} height={h} rx={2} fill={color} />;
              })}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
        <Legend color="var(--success)" label={t.outcomes.remembered} />
        <Legend color="var(--warning)" label={t.outcomes.difficult} />
        <Legend color="var(--danger)" label={t.outcomes.forgotten} />
      </figcaption>
      <table className="sr-only">
        <thead>
          <tr>
            <th>{t.stats.date}</th>
            <th>{t.outcomes.remembered}</th>
            <th>{t.outcomes.difficult}</th>
            <th>{t.outcomes.forgotten}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.date}>
              <td>{fmt.day(d.date)}</td>
              <td>{fmt.num(d.remembered)}</td>
              <td>{fmt.num(d.difficult)}</td>
              <td>{fmt.num(d.forgotten)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="size-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}
