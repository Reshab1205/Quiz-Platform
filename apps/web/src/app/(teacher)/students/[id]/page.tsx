'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, TableWrapper, Td, Th } from '@/components/ui/card';
import { PageHeader, Skeleton } from '@/components/ui/common';
import { apiFetch } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

interface StudentDetail {
  student: { id: string; email: string; createdAt: string };
  groups: { id: string; name: string; description: string }[];
  assignments: {
    id: string;
    quizId: string;
    quizTitle: string;
    status: string;
    attemptsUsed: number;
  }[];
  results: {
    attemptId: string;
    quizId: string;
    quizTitle: string;
    totalMarks: number;
    obtainedMarks: number;
    percentage: number;
    passed: boolean;
    submittedAt: string;
  }[];
}

export default function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();

  const { data, isLoading } = useQuery({
    queryKey: ['student', id],
    queryFn: () => apiFetch<StudentDetail>(`/students/${id}`),
  });

  if (isLoading || !data) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="space-y-6">
      <div className="text-xs text-zinc-500">
        <Link
          href="/students"
          className="inline-flex items-center gap-1 hover:text-zinc-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Students
        </Link>
      </div>

      <PageHeader
        title={data.student.email}
        description={`Added ${formatDateTime(data.student.createdAt)}`}
      />

      <Card>
        <h2 className="mb-3 text-sm font-semibold text-zinc-900">Group Memberships</h2>
        {data.groups.length === 0 ? (
          <p className="text-xs text-zinc-500">Not a member of any active groups.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {data.groups.map((g) => (
              <Link key={g.id} href={`/groups/${g.id}`}>
                <Badge tone="indigo">{g.name}</Badge>
              </Link>
            ))}
          </div>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-sm font-semibold text-zinc-900">Best Quiz Results</h2>
        {data.results.length === 0 ? (
          <p className="text-xs text-zinc-500">No completed quiz attempts yet.</p>
        ) : (
          <TableWrapper>
            <thead>
              <tr>
                <Th>Quiz</Th>
                <Th>Score</Th>
                <Th>Percentage</Th>
                <Th>Outcome</Th>
                <Th>Submitted</Th>
                <Th className="text-right">Inspect</Th>
              </tr>
            </thead>
            <tbody>
              {data.results.map((r) => (
                <tr key={r.attemptId} className="h-12">
                  <Td className="font-medium text-zinc-900">{r.quizTitle}</Td>
                  <Td className="font-mono text-xs">
                    {r.obtainedMarks}/{r.totalMarks}
                  </Td>
                  <Td className="font-mono text-xs">{r.percentage}%</Td>
                  <Td>
                    <Badge tone={r.passed ? 'emerald' : 'rose'}>
                      {r.passed ? 'Pass' : 'Fail'}
                    </Badge>
                  </Td>
                  <Td className="text-xs text-zinc-500">
                    {formatDateTime(r.submittedAt)}
                  </Td>
                  <Td className="text-right">
                    <Link href={`/quizzes/${r.quizId}/attempts/${r.attemptId}`}>
                      <Button variant="outline" size="sm">
                        View
                      </Button>
                    </Link>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrapper>
        )}
      </Card>
    </div>
  );
}
