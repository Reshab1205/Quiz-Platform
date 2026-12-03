'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  BookOpenCheck,
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  FolderKanban,
  Plus,
  Users,
} from 'lucide-react';
import { Badge, QuizStateBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, PageHeader, Skeleton, StatCard } from '@/components/ui/common';
import { apiFetch } from '@/lib/api';
import { DashboardData } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';

const PerformanceBarChart = dynamic(
  () =>
    import('@/components/charts/performance-bar-chart').then(
      (m) => m.PerformanceBarChart,
    ),
  { ssr: false, loading: () => <Skeleton className="h-56 w-full" /> },
);

export default function DashboardPage() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiFetch<DashboardData>('/dashboard'),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-56" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <EmptyState
        title="Unable to load dashboard"
        description={(error as Error)?.message || 'Please refresh and try again.'}
      />
    );
  }

  const o = data.overview;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Overview of quizzes, student cohorts, and assessment performance."
        actions={
          <>
            <Link href="/quizzes/new">
              <Button size="sm">
                <FileSpreadsheet className="h-4 w-4" />
                Upload Excel
              </Button>
            </Link>
            <Link href="/groups/new">
              <Button variant="outline" size="sm">
                <Plus className="h-4 w-4" />
                Create Group
              </Button>
            </Link>
            <Link href="/groups">
              <Button variant="outline" size="sm">
                <Users className="h-4 w-4" />
                Add Students
              </Button>
            </Link>
            <Link href="/reports">
              <Button variant="outline" size="sm">
                <BarChart3 className="h-4 w-4" />
                View Reports
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Quizzes"
          value={o.totalQuizzes}
          hint={`${o.draftQuizzes} drafts`}
          icon={<BookOpenCheck className="h-4 w-4" />}
        />
        <StatCard
          label="Published Quizzes"
          value={o.publishedQuizzes}
          hint={`${o.liveQuizzes} live · ${o.scheduledQuizzes} scheduled`}
          icon={<Activity className="h-4 w-4" />}
        />
        <StatCard
          label="Completed Quizzes"
          value={o.completedQuizzes}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <StatCard
          label="Average Score"
          value={`${o.averageScore}%`}
          icon={<BarChart3 className="h-4 w-4" />}
        />
        <StatCard
          label="Total Students"
          value={o.totalStudents}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          label="Total Groups"
          value={o.totalGroups}
          icon={<FolderKanban className="h-4 w-4" />}
        />
        <StatCard
          label="Total Attempts"
          value={o.totalAttempts}
          icon={<CalendarClock className="h-4 w-4" />}
        />
        <StatCard
          label="Live Assessments"
          value={o.liveQuizzes}
          hint={`${o.scheduledQuizzes} upcoming`}
          icon={<Activity className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                Quiz Performance Overview
              </h2>
              <p className="text-xs text-zinc-500">
                Average student score (%) across recent published quizzes
              </p>
            </div>
            <Link
              href="/reports"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              All reports
            </Link>
          </div>
          <PerformanceBarChart
            data={data.quizPerformance.map((q) => ({
              name: q.title.length > 18 ? `${q.title.slice(0, 18)}…` : q.title,
              averagePercentage: q.averagePercentage,
            }))}
            xKey="name"
            yKey="averagePercentage"
            label="Avg Score (%)"
          />
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">Group Performance</h2>
            <Link
              href="/groups"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Manage
            </Link>
          </div>
          {data.groupPerformance.length === 0 ? (
            <p className="py-12 text-center text-xs text-zinc-400">
              No group attempts recorded yet
            </p>
          ) : (
            <div className="space-y-3">
              {data.groupPerformance.map((g) => (
                <div
                  key={g.groupId}
                  className="flex items-center justify-between rounded-lg border border-zinc-100 bg-zinc-50/50 px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-medium text-zinc-900">{g.groupName}</p>
                    <p className="text-xs text-zinc-500">{g.attempts} completed</p>
                  </div>
                  <Badge tone="indigo">{g.averagePercentage}%</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">Recent Quizzes</h2>
            <Link
              href="/quizzes"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              View all
            </Link>
          </div>
          {data.recentQuizzes.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-400">
              Upload an Excel file to generate your first quiz.
            </p>
          ) : (
            <div className="divide-y divide-zinc-100">
              {data.recentQuizzes.map((q) => (
                <Link
                  key={q.id}
                  href={`/quizzes/${q.id}`}
                  className="flex items-center justify-between py-2.5 hover:bg-zinc-50 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate text-sm font-medium text-zinc-900">{q.title}</p>
                    <p className="text-xs text-zinc-500">
                      {q.questionCount} Qs · {q.totalMarks} marks
                    </p>
                  </div>
                  <QuizStateBadge state={q.derivedState} />
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">Upcoming Quizzes</h2>
          </div>
          {data.upcomingQuizzes.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-400">
              No scheduled upcoming quizzes.
            </p>
          ) : (
            <div className="divide-y divide-zinc-100">
              {data.upcomingQuizzes.map((q) => (
                <Link
                  key={q.id}
                  href={`/quizzes/${q.id}`}
                  className="block py-2.5 hover:bg-zinc-50 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <p className="truncate text-sm font-medium text-zinc-900">{q.title}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Starts {formatDateTime(q.startAt)} · {q.durationMinutes}m
                  </p>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">Recent Student Activity</h2>
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-400">
              No student attempts recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-zinc-100">
              {data.recentActivity.map((act) => (
                <Link
                  key={act.attemptId}
                  href={`/quizzes/${act.quizId}/attempts/${act.attemptId}`}
                  className="flex items-center justify-between py-2.5 hover:bg-zinc-50 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate text-xs font-medium text-zinc-900">
                      {act.email}
                    </p>
                    <p className="truncate text-xs text-zinc-500">{act.quizTitle}</p>
                  </div>
                  <div className="text-right">
                    {act.percentage !== null ? (
                      <Badge tone="emerald">{act.percentage}%</Badge>
                    ) : (
                      <Badge tone="amber">In progress</Badge>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
