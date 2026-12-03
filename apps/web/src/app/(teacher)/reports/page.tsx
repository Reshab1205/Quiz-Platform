'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download } from 'lucide-react';
import { QuizStateBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TableWrapper, Td, Th } from '@/components/ui/card';
import {
  EmptyState,
  PageHeader,
  Pagination,
  Skeleton,
} from '@/components/ui/common';
import { apiFetchPaginated, downloadBlob } from '@/lib/api';
import { Quiz } from '@/lib/types';

export default function ReportsPage() {
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['reports-quizzes', page],
    queryFn: () => apiFetchPaginated<Quiz>(`/quizzes?page=${page}&limit=15`),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Open detailed analytics or export Excel performance reports for any quiz."
      />

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="No quizzes available"
          description="Create and publish a quiz to view student participation and analytics."
          action={
            <Link href="/quizzes/new">
              <Button>Create Quiz</Button>
            </Link>
          }
        />
      ) : (
        <>
          <TableWrapper>
            <thead>
              <tr>
                <Th>Quiz</Th>
                <Th>State</Th>
                <Th>Questions</Th>
                <Th>Total Marks</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((q) => (
                <tr key={q.id} className="h-12 hover:bg-zinc-50">
                  <Td className="font-medium text-zinc-900">{q.title}</Td>
                  <Td>
                    <QuizStateBadge state={q.derivedState} />
                  </Td>
                  <Td className="font-mono text-xs">{q.questionCount}</Td>
                  <Td className="font-mono text-xs">{q.totalMarks}</Td>
                  <Td className="text-right">
                    <div className="inline-flex items-center gap-2">
                      <Link href={`/quizzes/${q.id}`}>
                        <Button variant="outline" size="sm">
                          Analytics
                        </Button>
                      </Link>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          downloadBlob(
                            `/quizzes/${q.id}/reports/export`,
                            `${q.title}_report.xlsx`,
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5" />
                        Export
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
    </div>
  );
}
