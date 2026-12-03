'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import * as React from 'react';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/common';
import { formatDateTime } from '@/lib/utils';

const REASON_MESSAGES: Record<string, { title: string; detail: string }> = {
  NOT_ASSIGNED: {
    title: 'Access Denied',
    detail:
      'Your email address is not authorized for this assessment or your access was revoked.',
  },
  QUIZ_NOT_STARTED: {
    title: 'Quiz Has Not Started',
    detail: 'This assessment is scheduled for a future time window.',
  },
  QUIZ_ENDED: {
    title: 'Quiz Window Ended',
    detail: 'The availability window for this assessment has already closed.',
  },
  QUIZ_NOT_FOUND: {
    title: 'Quiz Not Found',
    detail: 'This assessment link is invalid or has not been published.',
  },
  RATE_LIMITED: {
    title: 'Too Many Attempts',
    detail: 'You have made too many verification attempts. Please wait a minute and try again.',
  },
};

function DeniedInner() {
  const params = useParams<{ code: string }>();
  const searchParams = useSearchParams();
  const code = (params.code || '').toUpperCase();
  const reason = searchParams.get('reason') || 'NOT_ASSIGNED';
  const msg = searchParams.get('msg');
  const metaRaw = searchParams.get('meta');

  let meta: { startAt?: string; endAt?: string } = {};
  if (metaRaw) {
    try {
      meta = JSON.parse(metaRaw);
    } catch {
      meta = {};
    }
  }

  const info = REASON_MESSAGES[reason] || {
    title: 'Access Denied',
    detail: msg || 'You are not eligible to access this quiz.',
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4">
      <Card className="w-full max-w-md space-y-4 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <h1 className="text-lg font-semibold text-zinc-900">{info.title}</h1>
        <p className="text-sm text-zinc-600">{msg || info.detail}</p>

        {meta.startAt && (
          <p className="rounded-lg bg-zinc-100 px-3 py-2 text-xs text-zinc-700">
            Opens on: <strong>{formatDateTime(meta.startAt)}</strong>
          </p>
        )}
        {meta.endAt && (
          <p className="rounded-lg bg-zinc-100 px-3 py-2 text-xs text-zinc-700">
            Closed on: <strong>{formatDateTime(meta.endAt)}</strong>
          </p>
        )}

        <div className="pt-2">
          <Link href={`/q/${code}`}>
            <Button variant="outline" className="w-full">
              <ArrowLeft className="h-4 w-4" />
              Try Another Email
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default function AccessDeniedPage() {
  return (
    <React.Suspense fallback={<Skeleton className="mx-auto mt-20 h-64 w-full max-w-md" />}>
      <DeniedInner />
    </React.Suspense>
  );
}
