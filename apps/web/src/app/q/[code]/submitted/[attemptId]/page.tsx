'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton, StatCard } from '@/components/ui/common';
import { ApiError, apiFetch } from '@/lib/api';
import { cn, formatDateTime, formatDurationSeconds } from '@/lib/utils';

interface StudentResultResponse {
  available: boolean;
  reason?: string;
  availableAt?: string | null;
  showCorrectAnswers?: boolean;
  submission: {
    status: string;
    submittedAt: string | null;
    submissionType: string | null;
  };
  result?: {
    totalMarks: number;
    obtainedMarks: number;
    percentage: number;
    passed: boolean;
    correct: number;
    incorrect: number;
    unanswered: number;
    timeTakenSeconds: number;
    submittedAt: string;
  };
  breakdown?: {
    questionId: string;
    position: number;
    title: string;
    prompt: string;
    options: { index: number; text: string }[];
    selectedOptions: number[];
    correctOptions: number[];
    isCorrect: boolean;
    awardedMarks: number;
    marks: number;
  }[];
}

export default function SubmittedAttemptPage() {
  const params = useParams<{ code: string; attemptId: string }>();
  const router = useRouter();
  const code = (params.code || '').toUpperCase();
  const attemptId = params.attemptId;

  const { data, isLoading, error } = useQuery({
    queryKey: ['student-result', code, attemptId],
    queryFn: () =>
      apiFetch<StudentResultResponse>(
        `/student/quizzes/${code}/attempts/${attemptId}/result`,
      ),
    retry: false,
  });

  React.useEffect(() => {
    if (error instanceof ApiError && error.status === 401) {
      router.replace(`/q/${code}`);
    }
  }, [error, code, router]);

  if (isLoading || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-4">
        <Skeleton className="h-72 w-full max-w-xl" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <Card className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-zinc-900">
              Assessment Submitted
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Submitted on {formatDateTime(data.submission.submittedAt)} (
              {data.submission.submissionType || data.submission.status})
            </p>
          </div>

          {!data.available && (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-600">
              <Clock className="mx-auto mb-2 h-5 w-5 text-zinc-400" />
              {data.reason === 'AVAILABLE_AFTER_QUIZ_ENDS' && data.availableAt
                ? `Results will be visible after the quiz ends on ${formatDateTime(data.availableAt)}.`
                : data.reason === 'PENDING_TEACHER_RELEASE'
                  ? 'Your responses are recorded. Results will appear once released by your teacher.'
                  : 'Your responses have been recorded. Detailed scores are hidden for this assessment.'}
            </div>
          )}

          {data.available && data.result && (
            <div className="space-y-4 pt-2 text-left">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-zinc-700">Your Score</span>
                <Badge tone={data.result.passed ? 'emerald' : 'rose'}>
                  {data.result.passed ? 'Passed' : 'Not Passed'}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <StatCard
                  label="Marks"
                  value={`${data.result.obtainedMarks}/${data.result.totalMarks}`}
                />
                <StatCard label="Percentage" value={`${data.result.percentage}%`} />
                <StatCard
                  label="Time Taken"
                  value={formatDurationSeconds(data.result.timeTakenSeconds)}
                />
                <StatCard label="Correct" value={data.result.correct} />
                <StatCard label="Incorrect" value={data.result.incorrect} />
                <StatCard label="Unanswered" value={data.result.unanswered} />
              </div>
            </div>
          )}

          <div className="pt-2">
            <Link href={`/q/${code}/instructions`}>
              <Button variant="outline">Back to Quiz Overview</Button>
            </Link>
          </div>
        </Card>

        {data.available && data.breakdown && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-900">Question Review</h2>
            {data.breakdown.map((q) => (
              <Card key={q.questionId} className="p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-500">
                    Q{q.position} · {q.title}
                  </span>
                  <Badge tone={q.isCorrect ? 'emerald' : 'rose'}>
                    {q.isCorrect ? `+${q.awardedMarks}` : q.awardedMarks} / {q.marks}
                  </Badge>
                </div>
                <p className="text-sm font-medium text-zinc-900">{q.prompt}</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {q.options.map((o) => {
                    const isAns = q.correctOptions.includes(o.index);
                    const isSel = q.selectedOptions.includes(o.index);
                    return (
                      <div
                        key={o.index}
                        className={cn(
                          'rounded-lg border px-3 py-2 text-xs',
                          isAns
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : isSel
                              ? 'border-rose-300 bg-rose-50 text-rose-900'
                              : 'border-zinc-200 bg-zinc-50/50 text-zinc-700',
                        )}
                      >
                        <strong className="mr-1.5 font-mono">{o.index}.</strong>
                        {o.text}
                      </div>
                    );
                  })}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
