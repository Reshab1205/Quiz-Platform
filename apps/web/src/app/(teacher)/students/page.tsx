'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TableWrapper, Td, Th } from '@/components/ui/card';
import {
  EmptyState,
  PageHeader,
  Pagination,
  SearchInput,
  Skeleton,
} from '@/components/ui/common';
import { apiFetchPaginated } from '@/lib/api';

interface StudentRow {
  id: string;
  email: string;
  groupCount: number;
  assignedQuizzes: number;
  completedAttempts: number;
  averagePercentage: number | null;
}

export default function StudentsPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['students', { search, page }],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: '20' });
      if (search.trim()) qs.set('search', search.trim());
      return apiFetchPaginated<StudentRow>(`/students?${qs.toString()}`);
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        description="Rostered students across your groups and direct quiz assignments."
      />

      <div className="flex justify-end">
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search student email..."
          className="w-full sm:w-72"
        />
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No students rostered yet"
          description="Students appear automatically when you add them to a group or assign a quiz."
          action={
            <Link href="/groups/new">
              <Button>Create Group</Button>
            </Link>
          }
        />
      ) : (
        <>
          <TableWrapper>
            <thead>
              <tr>
                <Th>Email</Th>
                <Th>Groups</Th>
                <Th>Assigned Quizzes</Th>
                <Th>Completed Attempts</Th>
                <Th>Avg Score</Th>
                <Th className="text-right">Details</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((s) => (
                <tr key={s.id} className="h-12 hover:bg-zinc-50">
                  <Td className="font-medium text-zinc-900">{s.email}</Td>
                  <Td className="font-mono text-xs">{s.groupCount}</Td>
                  <Td className="font-mono text-xs">{s.assignedQuizzes}</Td>
                  <Td className="font-mono text-xs">{s.completedAttempts}</Td>
                  <Td>
                    {s.averagePercentage !== null ? (
                      <Badge tone="indigo">{s.averagePercentage}%</Badge>
                    ) : (
                      '—'
                    )}
                  </Td>
                  <Td className="text-right">
                    <Link href={`/students/${s.id}`}>
                      <Button variant="outline" size="sm">
                        View
                      </Button>
                    </Link>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrapper>
          <Pagination meta={data.meta} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
