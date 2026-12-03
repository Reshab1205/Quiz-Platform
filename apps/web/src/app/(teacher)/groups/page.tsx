'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderKanban, Plus, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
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
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ApiError, apiFetch, apiFetchPaginated } from '@/lib/api';
import { Group } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';

export default function GroupsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<Group | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['groups', { search, page }],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: '15' });
      if (search.trim()) qs.set('search', search.trim());
      return apiFetchPaginated<Group>(`/groups?${qs.toString()}`);
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/groups/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Group deleted');
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ['groups'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete group');
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Groups"
        description="Organize student batches and reuse them when assigning quizzes."
        actions={
          <Link href="/groups/new">
            <Button>
              <Plus className="h-4 w-4" />
              Create Group
            </Button>
          </Link>
        }
      />

      <div className="flex justify-end">
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search groups..."
          className="w-full sm:w-72"
        />
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-5 w-5" />}
          title="No groups yet"
          description="Create cohorts like MERN_BATCH_01 or REACT_BATCH_01 by pasting space-separated emails."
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
                <Th>Group Name</Th>
                <Th>Description</Th>
                <Th>Members</Th>
                <Th>Created</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((g) => (
                <tr key={g.id} className="h-12 hover:bg-zinc-50 transition-colors">
                  <Td>
                    <Link
                      href={`/groups/${g.id}`}
                      className="font-medium text-zinc-900 hover:text-indigo-600"
                    >
                      {g.name}
                    </Link>
                  </Td>
                  <Td className="max-w-xs truncate text-xs text-zinc-500">
                    {g.description || '—'}
                  </Td>
                  <Td>
                    <Badge tone="neutral">
                      <Users className="h-3 w-3" />
                      {g.memberCount}
                    </Badge>
                  </Td>
                  <Td className="text-xs text-zinc-500">
                    {formatDateTime(g.createdAt)}
                  </Td>
                  <Td className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Link href={`/groups/${g.id}`}>
                        <Button variant="outline" size="sm">
                          Manage
                        </Button>
                      </Link>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(g)}
                        aria-label="Delete group"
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
        title="Delete Group"
        description={`Delete group "${deleteTarget?.name}"? Historical quiz assignments and student attempts remain intact.`}
        confirmLabel="Delete Group"
        variant="danger"
        loading={deleteMut.isPending}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </div>
  );
}
