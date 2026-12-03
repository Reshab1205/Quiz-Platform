'use client';

import { useParams, useRouter } from 'next/navigation';
import * as React from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  LayoutGrid,
  Send,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/common';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ApiError, apiFetch } from '@/lib/api';
import { StudentAttemptState } from '@/lib/types';
import { cn } from '@/lib/utils';

interface LocalQuestionState {
  selectedOptions: number[];
  markedForReview: boolean;
  visited: boolean;
  clientSeq: number;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export default function ExamAttemptPage() {
  const params = useParams<{ code: string; attemptId: string }>();
  const router = useRouter();
  const code = (params.code || '').toUpperCase();
  const attemptId = params.attemptId;
  const storageKey = `qm:pending:${attemptId}`;

  const [loading, setLoading] = React.useState(true);
  const [data, setData] = React.useState<StudentAttemptState | null>(null);
  const [answersMap, setAnswersMap] = React.useState<Record<string, LocalQuestionState>>({});
  const [currentIdx, setCurrentIdx] = React.useState(0);
  const [saveStatus, setSaveStatus] = React.useState<'saved' | 'saving' | 'offline'>('saved');
  const [remainingMs, setRemainingMs] = React.useState<number | null>(null);
  const [submitModalOpen, setSubmitModalOpen] = React.useState(false);
  const [mobilePaletteOpen, setMobilePaletteOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const offsetMsRef = React.useRef<number>(0);
  const deadlineMsRef = React.useRef<number>(0);
  const pendingRef = React.useRef<Record<string, LocalQuestionState>>({});
  const retryDelayRef = React.useRef<number>(2000);
  const flushingRef = React.useRef<boolean>(false);
  const autoSubmittedRef = React.useRef<boolean>(false);
  const flushPendingRef = React.useRef<(() => Promise<void>) | null>(null);

  const persistPendingToStorage = React.useCallback(() => {
    try {
      if (Object.keys(pendingRef.current).length === 0) {
        localStorage.removeItem(storageKey);
      } else {
        localStorage.setItem(storageKey, JSON.stringify(pendingRef.current));
      }
    } catch {
      // ignore storage quota issues
    }
  }, [storageKey]);

  const flushPending = React.useCallback(async () => {
    if (flushingRef.current) return;
    const entries = Object.entries(pendingRef.current);
    if (entries.length === 0) return;

    flushingRef.current = true;
    setSaveStatus('saving');

    try {
      const payload = entries.slice(0, 100).map(([questionId, st]) => ({
        questionId,
        selectedOptions: st.selectedOptions,
        markedForReview: st.markedForReview,
        visited: st.visited,
        clientSeq: st.clientSeq,
      }));

      const res = await apiFetch<{ serverNow: string; deadlineAt: string }>(
        `/student/quizzes/${code}/attempts/${attemptId}/answers`,
        {
          method: 'POST',
          body: JSON.stringify({ answers: payload }),
        },
      );

      offsetMsRef.current = new Date(res.serverNow).getTime() - Date.now();
      deadlineMsRef.current = new Date(res.deadlineAt).getTime();

      for (const item of payload) {
        const cur = pendingRef.current[item.questionId];
        if (cur && cur.clientSeq <= item.clientSeq) {
          delete pendingRef.current[item.questionId];
        }
      }
      persistPendingToStorage();
      retryDelayRef.current = 2000;
      setSaveStatus('saved');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ATTEMPT_CLOSED') {
        pendingRef.current = {};
        localStorage.removeItem(storageKey);
        router.replace(`/q/${code}/submitted/${attemptId}`);
        return;
      }
      setSaveStatus('offline');
      const delay = retryDelayRef.current;
      retryDelayRef.current = Math.min(15000, delay * 2);
      setTimeout(() => {
        void flushPendingRef.current?.();
      }, delay);
    } finally {
      flushingRef.current = false;
    }
  }, [attemptId, code, persistPendingToStorage, router, storageKey]);

  React.useEffect(() => {
    flushPendingRef.current = flushPending;
  }, [flushPending]);

  // Initial load & recovery merge
  React.useEffect(() => {
    let active = true;
    async function load() {
      try {
        const state = await apiFetch<StudentAttemptState>(
          `/student/quizzes/${code}/attempts/${attemptId}`,
        );
        if (!active) return;

        if (state.attempt.status !== 'IN_PROGRESS') {
          localStorage.removeItem(storageKey);
          router.replace(`/q/${code}/submitted/${attemptId}`);
          return;
        }

        offsetMsRef.current =
          new Date(state.attempt.serverNow).getTime() - Date.now();
        deadlineMsRef.current = new Date(state.attempt.deadlineAt).getTime();

        const merged: Record<string, LocalQuestionState> = {};
        for (const q of state.questions) {
          merged[q.id] = {
            selectedOptions: [],
            markedForReview: false,
            visited: false,
            clientSeq: 0,
          };
        }
        for (const a of state.answers) {
          merged[a.questionId] = {
            selectedOptions: a.selectedOptions,
            markedForReview: a.markedForReview,
            visited: a.visited,
            clientSeq: a.clientSeq,
          };
        }

        // Merge unsynced localStorage pending answers if newer clientSeq
        try {
          const rawLocal = localStorage.getItem(storageKey);
          if (rawLocal) {
            const localMap = JSON.parse(rawLocal) as Record<
              string,
              LocalQuestionState
            >;
            for (const [qId, lState] of Object.entries(localMap)) {
              const serverSeq = merged[qId]?.clientSeq ?? 0;
              if (lState.clientSeq > serverSeq) {
                merged[qId] = lState;
                pendingRef.current[qId] = lState;
              }
            }
          }
        } catch {
          // ignore malformed local cache
        }

        // Mark first question visited if not yet visited
        if (state.questions.length > 0) {
          const firstId = state.questions[0].id;
          if (!merged[firstId].visited) {
            merged[firstId] = {
              ...merged[firstId],
              visited: true,
              clientSeq: merged[firstId].clientSeq + 1,
            };
            pendingRef.current[firstId] = merged[firstId];
            persistPendingToStorage();
          }
        }

        setData(state);
        setAnswersMap(merged);
        setRemainingMs(
          Math.max(0, deadlineMsRef.current - (Date.now() + offsetMsRef.current)),
        );
        setLoading(false);

        if (Object.keys(pendingRef.current).length > 0) {
          void flushPending();
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          router.replace(`/q/${code}`);
        } else {
          toast.error('Failed to load quiz attempt');
        }
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [attemptId, code, flushPending, persistPendingToStorage, router, storageKey]);

  const handleFinalSubmit = React.useCallback(
    async (isAuto = false) => {
      if (submitting) return;
      setSubmitting(true);
      try {
        const finalBatch = Object.entries(pendingRef.current).map(
          ([questionId, st]) => ({
            questionId,
            selectedOptions: st.selectedOptions,
            markedForReview: st.markedForReview,
            visited: st.visited,
            clientSeq: st.clientSeq,
          }),
        );

        await apiFetch(`/student/quizzes/${code}/attempts/${attemptId}/submit`, {
          method: 'POST',
          body: JSON.stringify({
            ...(finalBatch.length > 0 ? { answers: finalBatch.slice(0, 100) } : {}),
          }),
        });
        pendingRef.current = {};
        localStorage.removeItem(storageKey);
        if (!isAuto) toast.success('Assessment submitted');
        router.replace(`/q/${code}/submitted/${attemptId}`);
      } catch (err) {
        if (err instanceof ApiError && err.code === 'ATTEMPT_CLOSED') {
          localStorage.removeItem(storageKey);
          router.replace(`/q/${code}/submitted/${attemptId}`);
          return;
        }
        toast.error(err instanceof ApiError ? err.message : 'Submit failed');
        setSubmitting(false);
      }
    },
    [attemptId, code, router, storageKey, submitting],
  );

  // Countdown tick + auto-submit at 0
  React.useEffect(() => {
    if (loading || !data) return;
    const interval = setInterval(() => {
      const rem = deadlineMsRef.current - (Date.now() + offsetMsRef.current);
      setRemainingMs(Math.max(0, rem));
      if (rem <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void handleFinalSubmit(true);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [data, handleFinalSubmit, loading]);

  // Debounced autosave + 15s heartbeat + visibilitychange flush
  const scheduleDebounceSave = React.useCallback(() => {
    const t = setTimeout(() => {
      void flushPending();
    }, 800);
    return () => clearTimeout(t);
  }, [flushPending]);

  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const updateQuestionState = React.useCallback(
    (questionId: string, updater: (prev: LocalQuestionState) => Omit<LocalQuestionState, 'clientSeq'>) => {
      setAnswersMap((prev) => {
        const existing = prev[questionId] || {
          selectedOptions: [],
          markedForReview: false,
          visited: true,
          clientSeq: 0,
        };
        const nextBase = updater(existing);
        const next: LocalQuestionState = {
          ...nextBase,
          clientSeq: existing.clientSeq + 1,
        };
        pendingRef.current[questionId] = next;
        persistPendingToStorage();
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => {
          void flushPending();
        }, 800);
        return { ...prev, [questionId]: next };
      });
    },
    [flushPending, persistPendingToStorage],
  );

  React.useEffect(() => {
    void scheduleDebounceSave;
    const periodic = setInterval(() => {
      void flushPending();
    }, 15_000);
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        void flushPending();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(periodic);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [flushPending, scheduleDebounceSave]);

  const navigateTo = React.useCallback(
    (idx: number) => {
      if (!data || idx < 0 || idx >= data.questions.length) return;
      const targetQ = data.questions[idx];
      setCurrentIdx(idx);
      setAnswersMap((prev) => {
        const cur = prev[targetQ.id];
        if (cur && !cur.visited) {
          const next: LocalQuestionState = {
            ...cur,
            visited: true,
            clientSeq: cur.clientSeq + 1,
          };
          pendingRef.current[targetQ.id] = next;
          persistPendingToStorage();
          return { ...prev, [targetQ.id]: next };
        }
        return prev;
      });
    },
    [data, persistPendingToStorage],
  );

  // Keyboard shortcuts (1-4 / A-D select, Left/Right navigate)
  React.useEffect(() => {
    if (!data || submitModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const q = data.questions[currentIdx];
      if (!q) return;

      if (e.key === 'ArrowRight') {
        navigateTo(currentIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        navigateTo(currentIdx - 1);
      } else if (/^[1-9]$/.test(e.key)) {
        const optIdx = Number(e.key);
        if (q.options.some((o) => o.index === optIdx)) {
          updateQuestionState(q.id, (prev) => ({
            ...prev,
            visited: true,
            selectedOptions: [optIdx],
          }));
        }
      } else if (/^[a-d]$/i.test(e.key)) {
        const optIdx = e.key.toUpperCase().charCodeAt(0) - 64;
        if (q.options.some((o) => o.index === optIdx)) {
          updateQuestionState(q.id, (prev) => ({
            ...prev,
            visited: true,
            selectedOptions: [optIdx],
          }));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentIdx, data, navigateTo, submitModalOpen, updateQuestionState]);

  if (loading || !data) {
    return (
      <div className="flex min-h-screen flex-col bg-zinc-50 p-6">
        <Skeleton className="mb-6 h-14 w-full" />
        <Skeleton className="mx-auto h-96 w-full max-w-4xl" />
      </div>
    );
  }

  const questions = data.questions;
  const currentQ = questions[currentIdx];
  const currentState = answersMap[currentQ.id] || {
    selectedOptions: [],
    markedForReview: false,
    visited: true,
    clientSeq: 0,
  };

  // Summary counts for 5 states
  let countAnswered = 0;
  let countNotAnswered = 0;
  let countMarked = 0;
  let countAnsweredMarked = 0;
  let countNotVisited = 0;

  for (const q of questions) {
    const st = answersMap[q.id];
    const hasAns = (st?.selectedOptions?.length ?? 0) > 0;
    const marked = Boolean(st?.markedForReview);
    const visited = Boolean(st?.visited);

    if (hasAns && marked) countAnsweredMarked++;
    else if (hasAns) countAnswered++;
    else if (marked) countMarked++;
    else if (visited) countNotAnswered++;
    else countNotVisited++;
  }

  const remSec = remainingMs !== null ? Math.floor(remainingMs / 1000) : 9999;
  const timerTone =
    remSec < 60
      ? 'border-rose-300 bg-rose-50 text-rose-700'
      : remSec < 300
        ? 'border-amber-300 bg-amber-50 text-amber-800'
        : 'border-zinc-200 bg-zinc-50 text-zinc-900';

  const paletteContent = (
    <div className="space-y-4">
      <div className="grid grid-cols-5 gap-2">
        {questions.map((q, idx) => {
          const st = answersMap[q.id];
          const hasAns = (st?.selectedOptions?.length ?? 0) > 0;
          const marked = Boolean(st?.markedForReview);
          const visited = Boolean(st?.visited);
          const isCurrent = idx === currentIdx;

          let styleClass = 'border-zinc-200 bg-zinc-100 text-zinc-600';
          if (hasAns && marked) {
            styleClass = 'border-violet-300 bg-violet-50 text-violet-700';
          } else if (hasAns) {
            styleClass = 'border-emerald-300 bg-emerald-50 text-emerald-700';
          } else if (marked) {
            styleClass = 'border-violet-300 bg-violet-50 text-violet-700';
          } else if (visited) {
            styleClass = 'border-rose-300 bg-rose-50 text-rose-700';
          }

          return (
            <button
              key={q.id}
              type="button"
              onClick={() => {
                navigateTo(idx);
                setMobilePaletteOpen(false);
              }}
              className={cn(
                'relative flex h-10 w-10 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors',
                styleClass,
                isCurrent && 'ring-2 ring-indigo-600 ring-offset-1',
              )}
            >
              {q.position}
              {hasAns && marked && (
                <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
              )}
            </button>
          );
        })}
      </div>

      <div className="space-y-1.5 border-t border-zinc-200 pt-3 text-xs text-zinc-600">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2">
            <span className="h-3 w-3 rounded border border-emerald-300 bg-emerald-50" />
            Answered
          </span>
          <span className="font-mono">{countAnswered}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2">
            <span className="h-3 w-3 rounded border border-rose-300 bg-rose-50" />
            Not Answered
          </span>
          <span className="font-mono">{countNotAnswered}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2">
            <span className="h-3 w-3 rounded border border-violet-300 bg-violet-50" />
            Marked for Review
          </span>
          <span className="font-mono">{countMarked}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2">
            <span className="relative h-3 w-3 rounded border border-violet-300 bg-violet-50">
              <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
            </span>
            Answered &amp; Marked
          </span>
          <span className="font-mono">{countAnsweredMarked}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2">
            <span className="h-3 w-3 rounded border border-zinc-200 bg-zinc-100" />
            Not Visited
          </span>
          <span className="font-mono">{countNotVisited}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4">
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-zinc-900">
              {data.quiz.title}
            </h1>
            <p className="text-xs text-zinc-500">
              Question {currentIdx + 1} of {questions.length}
            </p>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden text-xs text-zinc-500 md:inline">
              {saveStatus === 'offline' ? (
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <WifiOff className="h-3.5 w-3.5" />
                  Offline — saved locally
                </span>
              ) : saveStatus === 'saving' ? (
                'Saving…'
              ) : (
                'Saved'
              )}
            </span>

            <div
              className={cn(
                'flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-sm font-semibold tabular-nums',
                timerTone,
              )}
            >
              <Clock className="h-3.5 w-3.5" />
              {remainingMs !== null ? formatCountdown(remainingMs) : '--:--'}
            </div>

            <Button
              variant="outline"
              size="sm"
              className="lg:hidden"
              onClick={() => setMobilePaletteOpen(true)}
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>

            <Button size="sm" onClick={() => setSubmitModalOpen(true)}>
              <Send className="h-3.5 w-3.5" />
              Submit
            </Button>
          </div>
        </div>
      </header>

      {/* Main Canvas + Right Palette */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 p-4 sm:p-6">
        <main className="flex-1 min-w-0">
          <div className="mx-auto max-w-3xl space-y-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-zinc-500">
                    QUESTION {currentQ.position}
                  </span>
                  {currentQ.difficulty && (
                    <Badge tone="neutral">{currentQ.difficulty}</Badge>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <Badge tone="emerald">+{currentQ.marks} marks</Badge>
                  {data.quiz.negativeMarking && currentQ.negativeMarks > 0 && (
                    <Badge tone="rose">-{currentQ.negativeMarks} wrong</Badge>
                  )}
                </div>
              </div>

              <p className="text-base font-medium leading-relaxed text-zinc-900">
                {currentQ.prompt}
              </p>

              <div className="mt-6 space-y-2.5">
                {currentQ.options.map((opt) => {
                  const selected = currentState.selectedOptions.includes(opt.index);
                  const letter = String.fromCharCode(64 + opt.index);
                  return (
                    <button
                      key={opt.index}
                      type="button"
                      onClick={() =>
                        updateQuestionState(currentQ.id, (prev) => ({
                          ...prev,
                          visited: true,
                          selectedOptions: [opt.index],
                        }))
                      }
                      className={cn(
                        'flex w-full items-start gap-3 rounded-xl border p-4 text-left text-sm transition-colors cursor-pointer',
                        selected
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-950'
                          : 'border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold',
                          selected
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-600',
                        )}
                      >
                        {letter}
                      </span>
                      <span className="pt-0.5 leading-snug">{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white p-3">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentIdx === 0}
                  onClick={() => navigateTo(currentIdx - 1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentState.selectedOptions.length === 0}
                  onClick={() =>
                    updateQuestionState(currentQ.id, (prev) => ({
                      ...prev,
                      visited: true,
                      selectedOptions: [],
                    }))
                  }
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear
                </Button>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant={currentState.markedForReview ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() =>
                    updateQuestionState(currentQ.id, (prev) => ({
                      ...prev,
                      visited: true,
                      markedForReview: !prev.markedForReview,
                    }))
                  }
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  {currentState.markedForReview ? 'Marked' : 'Mark for Review'}
                </Button>

                {currentIdx < questions.length - 1 ? (
                  <Button size="sm" onClick={() => navigateTo(currentIdx + 1)}>
                    Save &amp; Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => setSubmitModalOpen(true)}>
                    Review &amp; Submit
                  </Button>
                )}
              </div>
            </div>
          </div>
        </main>

        {/* Desktop Right Palette */}
        <aside className="hidden w-72 shrink-0 lg:block">
          <div className="sticky top-20 rounded-xl border border-zinc-200 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Question Navigator
            </h2>
            {paletteContent}
          </div>
        </aside>
      </div>

      {/* Mobile Palette Dialog */}
      <Dialog open={mobilePaletteOpen} onOpenChange={setMobilePaletteOpen}>
        <DialogContent title="Question Navigator">
          {paletteContent}
        </DialogContent>
      </Dialog>

      {/* Submit Confirmation Modal */}
      <Dialog open={submitModalOpen} onOpenChange={setSubmitModalOpen}>
        <DialogContent
          title="Submit Assessment?"
          description="Once submitted, you cannot change your answers for this attempt."
          className="max-w-md"
        >
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs">
            <div>
              Answered: <strong className="font-mono">{countAnswered + countAnsweredMarked}</strong>
            </div>
            <div>
              Not Answered: <strong className="font-mono">{countNotAnswered}</strong>
            </div>
            <div>
              Marked for Review: <strong className="font-mono">{countMarked + countAnsweredMarked}</strong>
            </div>
            <div>
              Not Visited: <strong className="font-mono">{countNotVisited}</strong>
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={submitting}
              onClick={() => setSubmitModalOpen(false)}
            >
              Return to Quiz
            </Button>
            <Button loading={submitting} onClick={() => handleFinalSubmit(false)}>
              Confirm &amp; Submit
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
