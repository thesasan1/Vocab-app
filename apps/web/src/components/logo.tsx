import { cn } from '@/lib/utils';

export function Logo({ className, withName = true }: { className?: string; withName?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-semibold tracking-tight', className)}>
      <span aria-hidden className="grid size-8 place-items-center rounded-[10px] bg-accent text-[15px] font-bold text-accent-foreground shadow-sm">
        V
      </span>
      {withName && <span className="text-[17px]">Vocab</span>}
    </span>
  );
}
