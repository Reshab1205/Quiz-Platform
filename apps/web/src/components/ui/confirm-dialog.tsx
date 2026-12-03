'use client';

import * as React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { Dialog, DialogContent } from './dialog';

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  variant = 'primary',
  loading = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  variant?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} description={description} className="max-w-md">
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button variant={variant} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function Stepper({
  steps,
  currentStep,
  onStepClick,
}: {
  steps: { number: number; label: string }[];
  currentStep: number;
  onStepClick?: (step: number) => void;
}) {
  return (
    <nav aria-label="Progress" className="mb-6 overflow-x-auto">
      <ol className="flex min-w-[640px] items-center gap-2 rounded-xl border border-zinc-200 bg-white p-3">
        {steps.map((step, idx) => {
          const isCompleted = step.number < currentStep;
          const isCurrent = step.number === currentStep;
          const clickable = Boolean(onStepClick && step.number < currentStep);

          return (
            <React.Fragment key={step.number}>
              <li className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && onStepClick?.(step.number)}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-medium transition-colors',
                    isCurrent && 'bg-indigo-50 text-indigo-700',
                    isCompleted && 'text-zinc-700 hover:bg-zinc-100 cursor-pointer',
                    !isCurrent && !isCompleted && 'text-zinc-400 cursor-default',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold',
                      isCurrent && 'bg-indigo-600 text-white',
                      isCompleted && 'bg-emerald-100 text-emerald-700',
                      !isCurrent && !isCompleted && 'bg-zinc-100 text-zinc-500',
                    )}
                  >
                    {isCompleted ? <Check className="h-3 w-3" /> : step.number}
                  </span>
                  <span className="whitespace-nowrap">{step.label}</span>
                </button>
              </li>
              {idx < steps.length - 1 && (
                <div className="h-px flex-1 bg-zinc-200 min-w-3" />
              )}
            </React.Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
