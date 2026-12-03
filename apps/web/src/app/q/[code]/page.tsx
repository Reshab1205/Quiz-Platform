'use client';

import { useParams, useRouter } from 'next/navigation';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, FileText, HelpCircle, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/common';
import { Input, Label } from '@/components/ui/input';
import { ApiError, apiFetch } from '@/lib/api';
import { PublicQuizInfo } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';

export default function StudentQuizEntryPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = (params.code || '').toUpperCase();

  const [email, setEmail] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  const { data: quiz, isLoading, error } = useQuery({
    queryKey: ['public-quiz', code],
    queryFn: () => apiFetch<PublicQuizInfo>(`/student/quizzes/${code}`),
    retry: false,
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch(`/student/quizzes/${code}/access`, {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      router.push(`/q/${code}/instructions`);
    } catch (err) {
      if (err instanceof ApiError) {
        const extra =
          err.details && typeof err.details === 'object'
            ? `&meta=${encodeURIComponent(JSON.stringify(err.details))}`
            : '';
        router.push(
          `/q/${code}/denied?reason=${encodeURIComponent(err.code)}&msg=${encodeURIComponent(err.message)}${extra}`,
        );
      } else {
        router.push(`/q/${code}/denied?reason=UNKNOWN`);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white">
          Q
        </span>
        <span className="text-base font-semibold tracking-tight text-zinc-900">
          QuizMaster Assessment
        </span>
      </div>

      {isLoading ? (
        <Skeleton className="h-72 w-full max-w-md" />
      ) : error || !quiz ? (
        <Card className="w-full max-w-md text-center space-y-3">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="text-base font-semibold text-zinc-900">
            Quiz Not Found or Unavailable
          </h1>
          <p className="text-sm text-zinc-500">
            This assessment link is invalid, has not been published yet, or is no longer available.
          </p>
        </Card>
      ) : (
        <Card className="w-full max-w-md space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs text-zinc-600">
                {quiz.accessCode}
              </code>
              <Badge
                tone={
                  quiz.availability === 'LIVE'
                    ? 'emerald'
                    : quiz.availability === 'UPCOMING'
                      ? 'indigo'
                      : 'neutral'
                }
              >
                {quiz.availability}
              </Badge>
            </div>
            <h1 className="text-lg font-semibold text-zinc-900">{quiz.title}</h1>
            {quiz.description && (
              <p className="text-sm text-zinc-600">{quiz.description}</p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-center text-xs">
            <div>
              <Clock className="mx-auto mb-1 h-4 w-4 text-zinc-400" />
              <div className="font-mono font-semibold text-zinc-900">
                {quiz.durationMinutes}m
              </div>
              <div className="text-zinc-500">Duration</div>
            </div>
            <div>
              <HelpCircle className="mx-auto mb-1 h-4 w-4 text-zinc-400" />
              <div className="font-mono font-semibold text-zinc-900">
                {quiz.questionCount}
              </div>
              <div className="text-zinc-500">Questions</div>
            </div>
            <div>
              <FileText className="mx-auto mb-1 h-4 w-4 text-zinc-400" />
              <div className="font-mono font-semibold text-zinc-900">
                {quiz.totalMarks}
              </div>
              <div className="text-zinc-500">Total Marks</div>
            </div>
          </div>

          <div className="text-xs text-zinc-500">
            Window: {formatDateTime(quiz.startAt)} — {formatDateTime(quiz.endAt)}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="student-email">Assigned Email Address</Label>
              <Input
                id="student-email"
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@example.com"
              />
            </div>

            <Button type="submit" className="w-full" loading={submitting}>
              Verify Eligibility &amp; Continue
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
