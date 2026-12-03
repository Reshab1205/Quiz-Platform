import * as React from 'react';
import { cn } from '@/lib/utils';

export type BadgeTone = 'neutral' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'violet';

const TONE_MAP: Record<BadgeTone, string> = {
  neutral: 'bg-zinc-50 text-zinc-700 ring-zinc-200',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
};

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset',
        TONE_MAP[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function QuizStateBadge({ state }: { state: string }) {
  switch (state) {
    case 'live':
      return <Badge tone="emerald">Live</Badge>;
    case 'scheduled':
      return <Badge tone="indigo">Scheduled</Badge>;
    case 'completed':
      return <Badge tone="violet">Completed</Badge>;
    case 'archived':
      return <Badge tone="neutral">Archived</Badge>;
    case 'draft':
    default:
      return <Badge tone="amber">Draft</Badge>;
  }
}
