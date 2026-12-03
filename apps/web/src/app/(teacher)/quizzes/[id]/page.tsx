'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowLeft,
  Copy,
  Download,
  ExternalLink,
  Pencil,
  Send,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { AssignmentBuilder } from '@/components/assignment-builder';
import { Badge, QuizStateBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, TableWrapper, Td, Th } from '@/components/ui/card';
import {
  EmptyState,
  PageHeader,
  Pagination,
  SearchInput,
  Skeleton,
  StatCard,
} from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { ApiError, apiFetch, apiFetchPaginated, downloadBlob } from '@/lib/api';
import {
  QuestionAnalytic,
  Quiz,
  QuizAnalytics,
  QuizAssignment,
  QuizReportRow,
  TeacherQuestion,
} from '@/lib/types';
import {
  cn,
  formatDateTime,
  formatDurationSeconds,
  toLocalInputValue,
} from '@/lib/utils';

const PerformanceBarChart = dynamic(
  () =>
    import('@/components/charts/performance-bar-chart').then(
      (m) => m.PerformanceBarChart,
    ),
  { ssr: false, loading: () => <Skeleton className="h-56 w-full" /> },
);

type TabKey = 'overview' | 'questions' | 'assignments' | 'results';

export default function QuizDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [tab, setTab] = React.useState<TabKey>('overview');

  // Sub-states
  const [qPage, setQPage] = React.useState(1);
  const [aPage, setAPage] = React.useState(1);
  const [aSearch, setASearch] = React.useState('');
  const [aStatus, setAStatus] = React.useState('');
  const [aGroupId, setAGroupId] = React.useState('');
  const [assignModalOpen, setAssignModalOpen] = React.useState(false);

  const [rPage, setRPage] = React.useState(1);
  const [rSearch, setRSearch] = React.useState('');
  const [rStatus, setRStatus] = React.useState('');
  const [rGroupId, setRGroupId] = React.useState('');
  const [rSort, setRSort] = React.useState('-score');

  const [editConfigOpen, setEditConfigOpen] = React.useState(false);
  const [editingQ, setEditingQ] = React.useState<TeacherQuestion | null>(null);
  const [revokeTarget, setRevokeTarget] = React.useState<QuizAssignment | null>(null);

  const { data: quiz, isLoading } = useQuery({
    queryKey: ['quiz', id],
    queryFn: () => apiFetch<Quiz>(`/quizzes/${id}`),
  });

  const { data: analytics } = useQuery({
    queryKey: ['quiz-analytics', id],
    queryFn: () => apiFetch<QuizAnalytics>(`/quizzes/${id}/analytics`),
    enabled: Boolean(quiz),
  });

  const { data: questionsData } = useQuery({
    queryKey: ['quiz-questions', id, qPage],
    queryFn: () =>
      apiFetchPaginated<TeacherQuestion>(
        `/quizzes/${id}/questions?page=${qPage}&limit=10`,
      ),
    enabled: tab === 'questions',
  });

  const { data: assignmentsData } = useQuery({
    queryKey: ['quiz-assignments', id, aPage, aSearch, aStatus, aGroupId],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(aPage), limit: '20' });
      if (aSearch.trim()) qs.set('search', aSearch.trim());
      if (aStatus) qs.set('status', aStatus);
      if (aGroupId) qs.set('groupId', aGroupId);
      return apiFetchPaginated<QuizAssignment>(
        `/quizzes/${id}/assignments?${qs.toString()}`,
      );
    },
    enabled: tab === 'assignments',
  });

  const { data: questionStats } = useQuery({
    queryKey: ['quiz-question-analytics', id],
    queryFn: () => apiFetch<QuestionAnalytic[]>(`/quizzes/${id}/analytics/questions`),
    enabled: tab === 'results',
  });

  const { data: reportsData } = useQuery({
    queryKey: ['quiz-reports', id, rPage, rSearch, rStatus, rGroupId, rSort],
    queryFn: () => {
      const qs = new URLSearchParams({
        page: String(rPage),
        limit: '20',
        sort: rSort,
      });
      if (rSearch.trim()) qs.set('search', rSearch.trim());
      if (rStatus) qs.set('status', rStatus);
      if (rGroupId) qs.set('groupId', rGroupId);
      return apiFetchPaginated<QuizReportRow>(
        `/quizzes/${id}/reports?${qs.toString()}`,
      );
    },
    enabled: tab === 'results',
  });

  const publishMut = useMutation({
    mutationFn: () => apiFetch(`/quizzes/${id}/publish`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Quiz published');
      qc.invalidateQueries({ queryKey: ['quiz', id] });
      qc.invalidateQueries({ queryKey: ['quizzes'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Publish failed'),
  });

  const archiveMut = useMutation({
    mutationFn: () => apiFetch(`/quizzes/${id}/archive`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Quiz archived');
      qc.invalidateQueries({ queryKey: ['quiz', id] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Archive failed'),
  });

  const releaseMut = useMutation({
    mutationFn: () => apiFetch(`/quizzes/${id}/release-results`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Results released to students');
      qc.invalidateQueries({ queryKey: ['quiz', id] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Release failed'),
  });

  const revokeMut = useMutation({
    mutationFn: (assignmentId: string) =>
      apiFetch(`/quizzes/${id}/assignments/${assignmentId}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Student access revoked');
      setRevokeTarget(null);
      qc.invalidateQueries({ queryKey: ['quiz-assignments', id] });
      qc.invalidateQueries({ queryKey: ['quiz-analytics', id] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Revoke failed'),
  });

  const deleteQuestionMut = useMutation({
    mutationFn: (qid: string) =>
      apiFetch(`/quizzes/${id}/questions/${qid}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Question deleted');
      qc.invalidateQueries({ queryKey: ['quiz-questions', id] });
      qc.invalidateQueries({ queryKey: ['quiz', id] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Delete failed'),
  });

  if (isLoading || !quiz) {
    return <Skeleton className="h-96 w-full" />;
  }

  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/q/${quiz.accessCode}` : '';

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-xs text-zinc-500">
        <Link href="/quizzes" className="inline-flex items-center gap-1 hover:text-zinc-900">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Quizzes
        </Link>
      </div>

      <PageHeader
        title={quiz.title}
        description={`${quiz.questionCount} questions · ${quiz.totalMarks} marks · ${quiz.durationMinutes} min`}
        actions={
          <>
            <QuizStateBadge state={quiz.derivedState} />
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(shareUrl);
                toast.success('Student link copied');
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              {quiz.accessCode}
            </Button>
            {quiz.status === 'PUBLISHED' && (
              <Link href={`/q/${quiz.accessCode}`} target="_blank">
                <Button variant="outline" size="sm">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Student Portal
                </Button>
              </Link>
            )}
            {quiz.status === 'DRAFT' && (
              <Button
                size="sm"
                onClick={() => publishMut.mutate()}
                loading={publishMut.isPending}
              >
                <Send className="h-3.5 w-3.5" />
                Publish
              </Button>
            )}
            {quiz.status === 'PUBLISHED' &&
              quiz.resultVisibility === 'MANUAL_RELEASE' &&
              !quiz.resultsReleasedAt && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => releaseMut.mutate()}
                  loading={releaseMut.isPending}
                >
                  Release Results
                </Button>
              )}
            {quiz.status !== 'ARCHIVED' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => archiveMut.mutate()}
                loading={archiveMut.isPending}
              >
                <Archive className="h-3.5 w-3.5" />
                Archive
              </Button>
            )}
          </>
        }
      />

      {/* Tabs */}
      <div className="flex gap-1 border-b border-zinc-200">
        {(
          [
            { key: 'overview', label: 'Overview' },
            { key: 'questions', label: `Questions (${quiz.questionCount})` },
            { key: 'assignments', label: 'Assignments' },
            { key: 'results', label: 'Results & Analytics' },
          ] as { key: TabKey; label: string }[]
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={cn(
              'border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
              tab === t.key
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-zinc-500 hover:text-zinc-900',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {analytics && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <StatCard label="Assigned" value={analytics.assigned} />
              <StatCard label="Completed" value={analytics.completed} />
              <StatCard label="Completion Rate" value={`${analytics.completionRate}%`} />
              <StatCard label="Average Score" value={`${analytics.averagePercentage}%`} />
            </div>
          )}

          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900">Configuration</h2>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditConfigOpen(true)}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Configuration
              </Button>
            </div>
            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs text-zinc-500">Subject / Topic</dt>
                <dd className="mt-0.5 font-medium text-zinc-900">
                  {quiz.subject || '—'} / {quiz.topic || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Availability Window</dt>
                <dd className="mt-0.5 text-zinc-900">
                  {formatDateTime(quiz.startAt)} → {formatDateTime(quiz.endAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Duration &amp; Attempts</dt>
                <dd className="mt-0.5 text-zinc-900">
                  {quiz.durationMinutes} min · Max {quiz.maxAttempts} attempt(s)
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Scoring</dt>
                <dd className="mt-0.5 text-zinc-900">
                  Pass ≥ {quiz.passPercentage}% · Negative marking:{' '}
                  {quiz.negativeMarking ? 'Enabled' : 'Disabled'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Result Visibility</dt>
                <dd className="mt-0.5 text-zinc-900">
                  {quiz.resultVisibility}
                  {quiz.showCorrectAnswers ? ' (shows answers after end)' : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Assigned Groups</dt>
                <dd className="mt-0.5 flex flex-wrap gap-1">
                  {quiz.assignedGroups.length === 0 ? (
                    <span className="text-zinc-500">None</span>
                  ) : (
                    quiz.assignedGroups.map((g) => (
                      <Badge key={g.groupId} tone="neutral">
                        {g.name} ({g.memberCountAtAssignment})
                      </Badge>
                    ))
                  )}
                </dd>
              </div>
            </dl>
            {quiz.instructions && (
              <div className="mt-4 border-t border-zinc-100 pt-4">
                <p className="text-xs font-medium text-zinc-500">Instructions</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-700">
                  {quiz.instructions}
                </p>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* QUESTIONS TAB */}
      {tab === 'questions' && (
        <div className="space-y-4">
          {quiz.status !== 'DRAFT' && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
              Questions are locked because this quiz is {quiz.status.toLowerCase()}.
            </div>
          )}

          {!questionsData ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <>
              <div className="space-y-3">
                {questionsData.items.map((q) => (
                  <Card key={q.id} className="p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-500">
                        Q{q.position} · {q.title}
                      </span>
                      <div className="flex items-center gap-2">
                        {q.difficulty && <Badge tone="neutral">{q.difficulty}</Badge>}
                        <Badge tone="emerald">{q.marks} mark(s)</Badge>
                        {quiz.status === 'DRAFT' && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingQ(q)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => deleteQuestionMut.mutate(q.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                    <p className="text-sm font-medium text-zinc-900">{q.prompt}</p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {q.options.map((opt) => (
                        <div
                          key={opt.index}
                          className={cn(
                            'rounded-lg border px-3 py-2 text-xs',
                            q.answerKey.includes(opt.index)
                              ? 'border-emerald-300 bg-emerald-50 font-medium text-emerald-900'
                              : 'border-zinc-200 bg-zinc-50/50 text-zinc-700',
                          )}
                        >
                          <span className="mr-1.5 font-mono font-semibold">
                            {opt.index}.
                          </span>
                          {opt.text}
                        </div>
                      ))}
                    </div>
                  </Card>
                ))}
              </div>
              <Pagination meta={questionsData.meta} onPageChange={setQPage} />
            </>
          )}
        </div>
      )}

      {/* ASSIGNMENTS TAB */}
      {tab === 'assignments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                value={aSearch}
                onChange={(v) => {
                  setASearch(v);
                  setAPage(1);
                }}
                placeholder="Search student email..."
                className="w-60"
              />
              <Select
                value={aStatus}
                onChange={(e) => {
                  setAStatus(e.target.value);
                  setAPage(1);
                }}
                className="w-36"
              >
                <option value="">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="REVOKED">Revoked</option>
              </Select>
              {quiz.assignedGroups.length > 0 && (
                <Select
                  value={aGroupId}
                  onChange={(e) => {
                    setAGroupId(e.target.value);
                    setAPage(1);
                  }}
                  className="w-48"
                >
                  <option value="">All groups</option>
                  {quiz.assignedGroups.map((g) => (
                    <option key={g.groupId} value={g.groupId}>
                      {g.name}
                    </option>
                  ))}
                </Select>
              )}
            </div>
            <Button onClick={() => setAssignModalOpen(true)}>
              <UserPlus className="h-4 w-4" />
              Assign More Students
            </Button>
          </div>

          {!assignmentsData ? (
            <Skeleton className="h-56 w-full" />
          ) : assignmentsData.items.length === 0 ? (
            <EmptyState
              title="No students assigned yet"
              description="Assign existing student groups or paste student emails directly."
              action={
                <Button onClick={() => setAssignModalOpen(true)}>Assign Students</Button>
              }
            />
          ) : (
            <>
              <TableWrapper>
                <thead>
                  <tr>
                    <Th>Student Email</Th>
                    <Th>Source</Th>
                    <Th>Access</Th>
                    <Th>Attempt Status</Th>
                    <Th>Attempts Used</Th>
                    <Th className="text-right">Action</Th>
                  </tr>
                </thead>
                <tbody>
                  {assignmentsData.items.map((a) => (
                    <tr key={a.id} className="h-12">
                      <Td className="font-medium text-zinc-900">{a.email}</Td>
                      <Td>
                        <div className="flex flex-wrap gap-1">
                          {a.sources.map((s, idx) => (
                            <Badge key={idx} tone={s.type === 'GROUP' ? 'indigo' : 'neutral'}>
                              {s.type === 'GROUP' ? s.groupName : 'Direct'}
                            </Badge>
                          ))}
                        </div>
                      </Td>
                      <Td>
                        <Badge tone={a.status === 'ACTIVE' ? 'emerald' : 'rose'}>
                          {a.status}
                        </Badge>
                      </Td>
                      <Td>
                        <Badge
                          tone={
                            a.attemptStatus === 'COMPLETED'
                              ? 'emerald'
                              : a.attemptStatus === 'IN_PROGRESS'
                                ? 'amber'
                                : 'neutral'
                          }
                        >
                          {a.attemptStatus}
                        </Badge>
                      </Td>
                      <Td className="font-mono text-xs">
                        {a.attemptsUsed}/{quiz.maxAttempts}
                      </Td>
                      <Td className="text-right">
                        {a.status === 'ACTIVE' && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={a.attemptsUsed > 0}
                            onClick={() => setRevokeTarget(a)}
                          >
                            Revoke
                          </Button>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrapper>
              <Pagination meta={assignmentsData.meta} onPageChange={setAPage} />
            </>
          )}
        </div>
      )}

      {/* RESULTS & ANALYTICS TAB */}
      {tab === 'results' && (
        <div className="space-y-6">
          <div className="flex justify-end">
            <Button
              variant="outline"
              onClick={() =>
                downloadBlob(`/quizzes/${id}/reports/export`, `${quiz.title}_report.xlsx`)
              }
            >
              <Download className="h-4 w-4" />
              Export Excel Report
            </Button>
          </div>

          {analytics && (
            <>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                <StatCard label="Assigned" value={analytics.assigned} />
                <StatCard label="Attempted" value={analytics.attempted} />
                <StatCard label="Completed" value={analytics.completed} />
                <StatCard label="Not Attempted" value={analytics.notAttempted} />
                <StatCard label="Completion Rate" value={`${analytics.completionRate}%`} />
                <StatCard
                  label="Average Score"
                  value={`${analytics.averageScore}/${analytics.totalMarks}`}
                />
                <StatCard label="Highest Score" value={analytics.highestScore} />
                <StatCard label="Lowest Score" value={analytics.lowestScore} />
                <StatCard label="Pass Rate" value={`${analytics.passRate}%`} />
                <StatCard
                  label="Avg Time"
                  value={formatDurationSeconds(analytics.averageTimeSeconds)}
                />
              </div>

              <Card>
                <h3 className="mb-3 text-sm font-semibold text-zinc-900">
                  Score Distribution
                </h3>
                <PerformanceBarChart
                  data={analytics.scoreDistribution}
                  xKey="range"
                  yKey="count"
                  label="Students"
                />
              </Card>
            </>
          )}

          {/* Student Report Table */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-zinc-900">Student Reports</h3>
              <div className="flex flex-wrap gap-2">
                <SearchInput
                  value={rSearch}
                  onChange={(v) => {
                    setRSearch(v);
                    setRPage(1);
                  }}
                  placeholder="Filter by email..."
                  className="w-52"
                />
                <Select
                  value={rStatus}
                  onChange={(e) => {
                    setRStatus(e.target.value);
                    setRPage(1);
                  }}
                  className="w-40"
                >
                  <option value="">All statuses</option>
                  <option value="completed">Completed</option>
                  <option value="in_progress">In Progress</option>
                  <option value="not_attempted">Not Attempted</option>
                  <option value="revoked">Revoked</option>
                </Select>
                {quiz.assignedGroups.length > 0 && (
                  <Select
                    value={rGroupId}
                    onChange={(e) => {
                      setRGroupId(e.target.value);
                      setRPage(1);
                    }}
                    className="w-40"
                  >
                    <option value="">All groups</option>
                    {quiz.assignedGroups.map((g) => (
                      <option key={g.groupId} value={g.groupId}>
                        {g.name}
                      </option>
                    ))}
                  </Select>
                )}
                <Select
                  value={rSort}
                  onChange={(e) => setRSort(e.target.value)}
                  className="w-40"
                >
                  <option value="-score">Highest Score</option>
                  <option value="score">Lowest Score</option>
                  <option value="email">Email (A–Z)</option>
                  <option value="-submittedAt">Latest Submit</option>
                </Select>
              </div>
            </div>

            {!reportsData ? (
              <Skeleton className="h-48 w-full" />
            ) : reportsData.items.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-500">
                No matching student records.
              </p>
            ) : (
              <>
                <TableWrapper>
                  <thead>
                    <tr>
                      <Th>Student Email</Th>
                      <Th>Groups</Th>
                      <Th>Status</Th>
                      <Th>Score</Th>
                      <Th>%</Th>
                      <Th>C / I / U</Th>
                      <Th>Time Taken</Th>
                      <Th className="text-right">Detail</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportsData.items.map((r) => (
                      <tr key={r.assignmentId} className="h-12">
                        <Td className="font-medium text-zinc-900">{r.email}</Td>
                        <Td className="text-xs text-zinc-500">
                          {r.groups.length > 0 ? r.groups.join(', ') : 'Direct'}
                        </Td>
                        <Td>
                          <Badge
                            tone={
                              r.status === 'completed'
                                ? 'emerald'
                                : r.status === 'in_progress'
                                  ? 'amber'
                                  : r.status === 'revoked'
                                    ? 'rose'
                                    : 'neutral'
                            }
                          >
                            {r.status}
                          </Badge>
                        </Td>
                        <Td className="font-mono text-xs">
                          {r.obtainedMarks !== null
                            ? `${r.obtainedMarks}/${r.totalMarks}`
                            : '—'}
                        </Td>
                        <Td className="font-mono text-xs">
                          {r.percentage !== null ? `${r.percentage}%` : '—'}
                        </Td>
                        <Td className="font-mono text-xs">
                          {r.correct !== null
                            ? `${r.correct} / ${r.incorrect} / ${r.unanswered}`
                            : '—'}
                        </Td>
                        <Td className="font-mono text-xs">
                          {formatDurationSeconds(r.timeTakenSeconds)}
                        </Td>
                        <Td className="text-right">
                          {r.bestAttemptId && (
                            <Link href={`/quizzes/${id}/attempts/${r.bestAttemptId}`}>
                              <Button variant="outline" size="sm">
                                Inspect
                              </Button>
                            </Link>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrapper>
                <Pagination meta={reportsData.meta} onPageChange={setRPage} />
              </>
            )}
          </Card>

          {/* Question-wise Analysis */}
          {questionStats && questionStats.length > 0 && (
            <Card className="space-y-3">
              <h3 className="text-sm font-semibold text-zinc-900">
                Question-wise Performance Analysis
              </h3>
              <TableWrapper>
                <thead>
                  <tr>
                    <Th>#</Th>
                    <Th>Question</Th>
                    <Th>Topic</Th>
                    <Th>Attempts</Th>
                    <Th>Correct</Th>
                    <Th>Accuracy</Th>
                  </tr>
                </thead>
                <tbody>
                  {questionStats.map((qs) => (
                    <tr key={qs.questionId} className="h-12">
                      <Td className="font-mono text-xs">{qs.position}</Td>
                      <Td className="max-w-xs truncate text-xs font-medium text-zinc-900">
                        {qs.title}
                      </Td>
                      <Td className="text-xs text-zinc-500">{qs.topic || '—'}</Td>
                      <Td className="font-mono text-xs">{qs.attempts}</Td>
                      <Td className="font-mono text-xs">{qs.correct}</Td>
                      <Td>
                        <Badge tone={qs.accuracy >= 50 ? 'emerald' : 'amber'}>
                          {qs.accuracy}%
                        </Badge>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrapper>
            </Card>
          )}
        </div>
      )}

      {/* Assign Modal */}
      <Dialog open={assignModalOpen} onOpenChange={setAssignModalOpen}>
        <DialogContent
          title="Assign Students"
          description="Select groups or paste space-separated student emails."
          className="max-w-3xl"
        >
          <AssignmentBuilder
            quizId={id}
            onAssigned={() => {
              setAssignModalOpen(false);
              qc.invalidateQueries({ queryKey: ['quiz-assignments', id] });
              qc.invalidateQueries({ queryKey: ['quiz', id] });
              qc.invalidateQueries({ queryKey: ['quiz-analytics', id] });
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Edit Config Modal */}
      <EditQuizConfigDialog
        quiz={quiz}
        open={editConfigOpen}
        onOpenChange={setEditConfigOpen}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: ['quiz', id] });
        }}
      />

      {/* Edit Question Modal */}
      <EditQuestionDialog
        quizId={id}
        question={editingQ}
        onClose={() => setEditingQ(null)}
        onSaved={() => {
          setEditingQ(null);
          qc.invalidateQueries({ queryKey: ['quiz-questions', id] });
          qc.invalidateQueries({ queryKey: ['quiz', id] });
        }}
      />

      {/* Revoke Confirm */}
      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title="Revoke Student Access"
        description={`Revoke quiz access for ${revokeTarget?.email}? They will no longer be able to start the quiz.`}
        confirmLabel="Revoke Access"
        variant="danger"
        loading={revokeMut.isPending}
        onConfirm={() => revokeTarget && revokeMut.mutate(revokeTarget.id)}
      />
    </div>
  );
}

function EditQuizConfigDialog({
  quiz,
  open,
  onOpenChange,
  onSaved,
}: {
  quiz: Quiz;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Edit Quiz Configuration" className="max-w-2xl">
        {open && (
          <EditQuizConfigForm
            key={`${quiz.id}-${quiz.updatedAt}`}
            quiz={quiz}
            onCancel={() => onOpenChange(false)}
            onSaved={() => {
              onOpenChange(false);
              onSaved();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditQuizConfigForm({
  quiz,
  onCancel,
  onSaved,
}: {
  quiz: Quiz;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = React.useState({
    title: quiz.title,
    description: quiz.description,
    instructions: quiz.instructions,
    durationMinutes: quiz.durationMinutes,
    startAt: toLocalInputValue(quiz.startAt),
    endAt: toLocalInputValue(quiz.endAt),
    maxAttempts: quiz.maxAttempts,
    passPercentage: quiz.passPercentage,
    negativeMarking: quiz.negativeMarking,
    resultVisibility: quiz.resultVisibility,
    showCorrectAnswers: quiz.showCorrectAnswers,
  });
  const [saving, setSaving] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch(`/quizzes/${quiz.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...form,
          durationMinutes: Number(form.durationMinutes),
          maxAttempts: Number(form.maxAttempts),
          passPercentage: Number(form.passPercentage),
          startAt: new Date(form.startAt).toISOString(),
          endAt: new Date(form.endAt).toISOString(),
        }),
      });
      toast.success('Configuration updated');
      onSaved();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <Label>Title</Label>
        <Input
          required
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
      </div>
      <div>
        <Label>Instructions</Label>
        <Textarea
          rows={3}
          value={form.instructions}
          onChange={(e) => setForm({ ...form, instructions: e.target.value })}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label>Start Date &amp; Time</Label>
          <Input
            type="datetime-local"
            required
            value={form.startAt}
            onChange={(e) => setForm({ ...form, startAt: e.target.value })}
          />
        </div>
        <div>
          <Label>End Date &amp; Time</Label>
          <Input
            type="datetime-local"
            required
            value={form.endAt}
            onChange={(e) => setForm({ ...form, endAt: e.target.value })}
          />
        </div>
        <div>
          <Label>Duration (minutes)</Label>
          <Input
            type="number"
            min={1}
            max={600}
            value={form.durationMinutes}
            onChange={(e) =>
              setForm({ ...form, durationMinutes: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <Label>Max Attempts</Label>
          <Input
            type="number"
            min={1}
            max={10}
            value={form.maxAttempts}
            onChange={(e) =>
              setForm({ ...form, maxAttempts: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <Label>Pass Percentage</Label>
          <Input
            type="number"
            min={0}
            max={100}
            value={form.passPercentage}
            onChange={(e) =>
              setForm({ ...form, passPercentage: Number(e.target.value) })
            }
          />
        </div>
        <div>
          <Label>Result Visibility</Label>
          <Select
            value={form.resultVisibility}
            onChange={(e) =>
              setForm({
                ...form,
                resultVisibility: e.target.value as Quiz['resultVisibility'],
              })
            }
          >
            <option value="IMMEDIATE">Immediate</option>
            <option value="AFTER_QUIZ_ENDS">After quiz ends</option>
            <option value="MANUAL_RELEASE">Manual release</option>
            <option value="HIDDEN">Hidden</option>
          </Select>
        </div>
      </div>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.negativeMarking}
            onChange={(e) =>
              setForm({ ...form, negativeMarking: e.target.checked })
            }
          />
          Negative Marking
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.showCorrectAnswers}
            onChange={(e) =>
              setForm({ ...form, showCorrectAnswers: e.target.checked })
            }
          />
          Show Correct Answers After Quiz Ends
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save Changes
        </Button>
      </div>
    </form>
  );
}

function EditQuestionDialog({
  quizId,
  question,
  onClose,
  onSaved,
}: {
  quizId: string;
  question: TeacherQuestion | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={Boolean(question)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Edit Question #${question?.position ?? ''}`}>
        {question && (
          <EditQuestionForm
            key={question.id}
            quizId={quizId}
            question={question}
            onClose={onClose}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditQuestionForm({
  quizId,
  question,
  onClose,
  onSaved,
}: {
  quizId: string;
  question: TeacherQuestion;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [prompt, setPrompt] = React.useState(question.prompt);
  const [marks, setMarks] = React.useState(question.marks);
  const [negativeMarks, setNegativeMarks] = React.useState(question.negativeMarks);
  const [saving, setSaving] = React.useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch(`/quizzes/${quizId}/questions/${question.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          prompt,
          marks: Number(marks),
          negativeMarks: Number(negativeMarks),
        }),
      });
      toast.success('Question updated');
      onSaved();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div>
        <Label>Question Description</Label>
        <Textarea
          rows={3}
          required
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Marks</Label>
          <Input
            type="number"
            step="0.5"
            min={0.5}
            value={marks}
            onChange={(e) => setMarks(Number(e.target.value))}
          />
        </div>
        <div>
          <Label>Negative Marks</Label>
          <Input
            type="number"
            step="0.25"
            min={0}
            value={negativeMarks}
            onChange={(e) => setNegativeMarks(Number(e.target.value))}
          />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save Question
        </Button>
      </div>
    </form>
  );
}
