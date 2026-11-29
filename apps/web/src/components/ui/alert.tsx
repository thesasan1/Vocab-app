import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const styles = {
  error: { box: 'bg-danger-soft text-danger', Icon: AlertCircle },
  success: { box: 'bg-success-soft text-success', Icon: CheckCircle2 },
  info: { box: 'bg-accent-soft text-accent-soft-foreground', Icon: Info },
} as const;

export function Alert({ tone = 'info', children, className }: { tone?: keyof typeof styles; children: ReactNode; className?: string }) {
  const { box, Icon } = styles[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm animate-enter', box, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 text-foreground/90">{children}</div>
    </div>
  );
}
