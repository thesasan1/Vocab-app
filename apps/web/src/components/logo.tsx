import { cn } from '@/lib/utils';

export function Logo({ className, withName = true }: { className?: string; withName?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-semibold tracking-tight', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static SVG, no optimisation needed */}
      <img src="/icons/icon-any.svg" alt="" aria-hidden width={32} height={32} className="size-8 shrink-0" />
      {withName && <span className="text-[17px]">Vocab</span>}
    </span>
  );
}
