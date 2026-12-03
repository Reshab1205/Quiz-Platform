'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowRight, Clock, FileCheck2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/common';
import { ApiError, apiFetch } from '@/lib/api';
import { StudentSessionInfo } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';

export default function StudentInstructionsPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = (params.code || '').toUpperCase();
  const [starting, setStarting] = React.useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['student-session', code],
    queryFn: () => apiFetch<StudentSessionInfo>(`/student/quizzes/${code}/session`),
    retry: false,
  });

  React.useEffect(() => {
    if (error instanceof ApiError && error.status === 401) {
      router.replace(`/q/${code}`);
    }
  }, [error, code, router]);

  async function handleStartOrResume() {
    setStarting(true);
    try {
      const attempt = await apiFetch<{ id: string }>(
        `/student/quizzes/${code}/attempts`,
        { method: 'POST' },
      );
      router.push(`/q/${code}/attempt/${attempt.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to start quiz');
    } finally {
      setStarting(false);
    }
  }

  if (isLoading || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-4">
        <Skeleton className="h-96 w-full max-w-xl" />
      </div>
    );
  }

  const q = data.quiz;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 py-10">
      <div className="w-full max-w-xl space-y-5">
        <div className="flex items-center justify-between text-xs text-zinc-500">
          <span>
            Signed in as <strong className="text-zinc-900">{data.email}</strong>
          </span>
          <Link href={`/q/${code}`} className="text-indigo-600 hover:underline">
            Switch email
          </Link>
        </div>

        <Card className="space-y-5">
          <div>
            <h1 className="text-xl font-semibold text-zinc-900">{q.title}</h1>
            {q.description && (
              <p className="mt-1 text-sm text-zinc-600">{q.description}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs sm:grid-cols-4">
            <div>
              <div className="text-zinc-500">Duration</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-zinc-900">
                {q.durationMinutes} min
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Questions</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-zinc-900">
                {q.questionCount}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Total Marks</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-zinc-900">
                {q.totalMarks}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Attempts</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-zinc-900">
                {data.attemptsUsed} / {data.maxAttempts}
              </div>
            </div>
          </div>

          <div className="space-y-2 text-xs text-zinc-600">
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-zinc-400" />
              <span>
                Window: {formatDateTime(q.startAt)} to {formatDateTime(q.endAt)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 text-zinc-400" />
              <span>
                Negative marking:{' '}
                <strong>{q.negativeMarking ? 'Enabled' : 'Disabled'}</strong> · Passing
                score: <strong>{q.passPercentage}%</strong>
              </span>
            </div>
          </div>

          {q.instructions && (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Instructions
              </h2>
              <p className="mt-1.5 whitespace-pre-wrap text-sm text-zinc-700">
                {q.instructions}
              </p>
            </div>
          )}

          {data.canStart ? (
            <Button
              size="lg"
              className="w-full"
              loading={starting}
              onClick={handleStartOrResume}
            >
              {data.inProgressAttemptId ? 'Resume Assessment' : 'Start Assessment'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              {data.reason === 'MAX_ATTEMPTS_REACHED'
                ? 'You have used all allowed attempts for this assessment.'
                : data.reason === 'QUIZ_ENDED'
                  ? 'This assessment window has closed.'
                  : 'You cannot start a new attempt right now.'}
            </div>
          )}
        </Card>

        {data.attempts.length > 0 && (
          <Card className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-900">Your Attempts</h2>
            <div className="divide-y divide-zinc-100">
              {data.attempts.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <div>
                    <span className="font-medium text-zinc-900">
                      Attempt #{a.attemptNo}
                    </span>
                    <span className="ml-2 text-zinc-500">
                      {formatDateTime(a.submittedAt || a.startedAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      tone={a.status === 'IN_PROGRESS' ? 'amber' : 'emerald'}
                    >
                      {a.status}
                    </Badge>
                    {a.status !== 'IN_PROGRESS' && (
                      <Link href={`/q/${code}/submitted/${a.id}`}>
                        <Button variant="outline" size="sm">
                          <FileCheck2 className="h-3.5 w-3.5" />
                          View Status
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
