'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { PageHeader, Skeleton, StatCard } from '@/components/ui/common';
import { apiFetch } from '@/lib/api';
import { cn, formatDateTime, formatDurationSeconds } from '@/lib/utils';

interface AttemptDetailResponse {
  quiz: { id: string; title: string; totalMarks: number; passPercentage: number };
  attempt: {
    id: string;
    email: string;
    attemptNo: number;
    status: string;
    startedAt: string;
    submittedAt: string | null;
    submissionType: string | null;
  };
  result: {
    totalMarks: number;
    obtainedMarks: number;
    percentage: number;
    passed: boolean;
    correct: number;
    incorrect: number;
    unanswered: number;
    timeTakenSeconds: number;
  } | null;
  questions: {
    questionId: string;
    position: number;
    title: string;
    prompt: string;
    options: { index: number; text: string }[];
    answerKey: number[];
    selectedOptions: number[];
    markedForReview: boolean;
    isCorrect: boolean;
    awardedMarks: number;
    marks: number;
    negativeMarks: number;
    topic: string | null;
    difficulty: string | null;
  }[];
}

export default function AttemptDetailPage() {
  const { id, attemptId } = useParams<{ id: string; attemptId: string }>();

  const { data, isLoading } = useQuery({
    queryKey: ['quiz-attempt-detail', id, attemptId],
    queryFn: () =>
      apiFetch<AttemptDetailResponse>(`/quizzes/${id}/attempts/${attemptId}`),
  });

  if (isLoading || !data) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="space-y-6">
      <div className="text-xs text-zinc-500">
        <Link
          href={`/quizzes/${id}`}
          className="inline-flex items-center gap-1 hover:text-zinc-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {data.quiz.title}
        </Link>
      </div>

      <PageHeader
        title={data.attempt.email}
        description={`Attempt #${data.attempt.attemptNo} · Submitted ${formatDateTime(data.attempt.submittedAt)} (${data.attempt.submissionType || data.attempt.status})`}
        actions={
          data.result && (
            <Badge tone={data.result.passed ? 'emerald' : 'rose'}>
              {data.result.passed ? 'Passed' : 'Failed'}
            </Badge>
          )
        }
      />

      {data.result && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          <StatCard
            label="Score"
            value={`${data.result.obtainedMarks}/${data.result.totalMarks}`}
          />
          <StatCard label="Percentage" value={`${data.result.percentage}%`} />
          <StatCard label="Correct" value={data.result.correct} />
          <StatCard label="Incorrect" value={data.result.incorrect} />
          <StatCard
            label="Time Taken"
            value={formatDurationSeconds(data.result.timeTakenSeconds)}
          />
        </div>
      )}

      <div className="space-y-3">
        {data.questions.map((q) => (
          <Card key={q.questionId} className="p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-500">
                Q{q.position} · {q.title}
              </span>
              <div className="flex items-center gap-2">
                {q.selectedOptions.length === 0 ? (
                  <Badge tone="neutral">Unanswered (0)</Badge>
                ) : q.isCorrect ? (
                  <Badge tone="emerald">Correct (+{q.awardedMarks})</Badge>
                ) : (
                  <Badge tone="rose">Incorrect ({q.awardedMarks})</Badge>
                )}
              </div>
            </div>
            <p className="text-sm font-medium text-zinc-900">{q.prompt}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {q.options.map((opt) => {
                const isSelected = q.selectedOptions.includes(opt.index);
                const isAnswer = q.answerKey.includes(opt.index);
                return (
                  <div
                    key={opt.index}
                    className={cn(
                      'flex items-center justify-between rounded-lg border px-3 py-2 text-xs',
                      isAnswer
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : isSelected
                          ? 'border-rose-300 bg-rose-50 text-rose-900'
                          : 'border-zinc-200 bg-zinc-50/50 text-zinc-700',
                    )}
                  >
                    <span>
                      <strong className="mr-1.5 font-mono">{opt.index}.</strong>
                      {opt.text}
                    </span>
                    <span className="text-[11px] font-medium">
                      {isAnswer && isSelected
                        ? 'Selected (Correct)'
                        : isAnswer
                          ? 'Correct Answer'
                          : isSelected
                            ? 'Selected'
                            : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
