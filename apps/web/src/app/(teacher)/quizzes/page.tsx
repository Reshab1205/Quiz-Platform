'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { QuizStateBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TableWrapper, Td, Th } from '@/components/ui/card';
import {
  EmptyState,
  PageHeader,
  Pagination,
  SearchInput,
  Skeleton,
} from '@/components/ui/common';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ApiError, apiFetch, apiFetchPaginated } from '@/lib/api';
import { Quiz } from '@/lib/types';
import { cn, formatDateTime } from '@/lib/utils';

const STATES = [
  { key: '', label: 'All' },
  { key: 'draft', label: 'Draft' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'live', label: 'Live' },
  { key: 'completed', label: 'Completed' },
  { key: 'archived', label: 'Archived' },
];

export default function QuizzesPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<Quiz | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['quizzes', { search, state, page }],
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set('page', String(page));
      qs.set('limit', '15');
      if (search.trim()) qs.set('search', search.trim());
      if (state) qs.set('state', state);
      return apiFetchPaginated<Quiz>(`/quizzes?${qs.toString()}`);
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/quizzes/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Quiz deleted');
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ['quizzes'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete quiz');
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quizzes"
        description="Manage Excel-imported assessments, schedules, and assignments."
        actions={
          <Link href="/quizzes/new">
            <Button>
              <Plus className="h-4 w-4" />
              Create Quiz
            </Button>
          </Link>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 rounded-lg border border-zinc-200 bg-white p-1">
          {STATES.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => {
                setState(s.key);
                setPage(1);
              }}
              className={cn(
                'rounded-md px-3 py-1 text-xs font-medium transition-colors',
                state === s.key
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:bg-zinc-100',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>

        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search title, topic, code..."
          className="w-full sm:w-64"
        />
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet className="h-5 w-5" />}
          title="No quizzes found"
          description="Upload an Excel question bank to automatically validate and generate a quiz."
          action={
            <Link href="/quizzes/new">
              <Button>Upload Excel</Button>
            </Link>
          }
        />
      ) : (
        <>
          <TableWrapper>
            <thead>
              <tr>
                <Th>Quiz</Th>
                <Th>Status</Th>
                <Th>Access Code</Th>
                <Th>Questions</Th>
                <Th>Window</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((q) => (
                <tr key={q.id} className="h-12 hover:bg-zinc-50 transition-colors">
                  <Td>
                    <Link
                      href={`/quizzes/${q.id}`}
                      className="font-medium text-zinc-900 hover:text-indigo-600"
                    >
                      {q.title}
                    </Link>
                    {q.topic && <div className="text-xs text-zinc-500">{q.topic}</div>}
                  </Td>
                  <Td>
                    <QuizStateBadge state={q.derivedState} />
                  </Td>
                  <Td>
                    <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs text-zinc-700">
                      {q.accessCode}
                    </code>
                  </Td>
                  <Td className="font-mono text-xs">
                    {q.questionCount} Qs · {q.totalMarks} marks
                  </Td>
                  <Td className="text-xs text-zinc-500">
                    <div>{formatDateTime(q.startAt)}</div>
                    <div>to {formatDateTime(q.endAt)}</div>
                  </Td>
                  <Td className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Link href={`/quizzes/${q.id}`}>
                        <Button variant="outline" size="sm">
                          Open
                        </Button>
                      </Link>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(q)}
                        aria-label="Delete quiz"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-zinc-500" />
                      </Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrapper>

          <Pagination meta={data.meta} onPageChange={setPage} />
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Quiz"
        description={`Are you sure you want to delete "${deleteTarget?.title}"? Historical attempt records are preserved.`}
        confirmLabel="Delete"
        variant="danger"
        loading={deleteMut.isPending}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
}
