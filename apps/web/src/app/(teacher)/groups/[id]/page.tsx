'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil, Trash2, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { EmailPreviewInput } from '@/components/email-preview-input';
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
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Label, Textarea } from '@/components/ui/input';
import { ApiError, apiFetch, apiFetchPaginated } from '@/lib/api';
import { Group, GroupMember } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';

export default function GroupDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [addModalOpen, setAddModalOpen] = React.useState(false);
  const [addEmails, setAddEmails] = React.useState('');
  const [editOpen, setEditOpen] = React.useState(false);
  const [editName, setEditName] = React.useState('');
  const [editDesc, setEditDesc] = React.useState('');
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  const { data: group, isLoading } = useQuery({
    queryKey: ['group', id],
    queryFn: () => apiFetch<Group>(`/groups/${id}`),
  });

  const { data: membersData, isLoading: loadingMembers } = useQuery({
    queryKey: ['group-members', id, { search, page }],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: '20' });
      if (search.trim()) qs.set('search', search.trim());
      return apiFetchPaginated<GroupMember>(`/groups/${id}/members?${qs.toString()}`);
    },
  });

  const addMut = useMutation({
    mutationFn: (emails: string) =>
      apiFetch<{ added: number; alreadyMember: number }>(`/groups/${id}/members`, {
        method: 'POST',
        body: JSON.stringify({ emails }),
      }),
    onSuccess: (res) => {
      toast.success(`Added ${res.added} member(s) (${res.alreadyMember} already in group)`);
      setAddEmails('');
      setAddModalOpen(false);
      qc.invalidateQueries({ queryKey: ['group', id] });
      qc.invalidateQueries({ queryKey: ['group-members', id] });
      qc.invalidateQueries({ queryKey: ['groups'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to add'),
  });

  const removeMut = useMutation({
    mutationFn: (memberIds: string[]) =>
      apiFetch<{ removed: number }>(`/groups/${id}/members/remove`, {
        method: 'POST',
        body: JSON.stringify({ memberIds }),
      }),
    onSuccess: (res) => {
      toast.success(`Removed ${res.removed} member(s)`);
      setSelectedIds([]);
      qc.invalidateQueries({ queryKey: ['group', id] });
      qc.invalidateQueries({ queryKey: ['group-members', id] });
      qc.invalidateQueries({ queryKey: ['groups'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Failed to remove'),
  });

  const updateMut = useMutation({
    mutationFn: () =>
      apiFetch(`/groups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editName, description: editDesc }),
      }),
    onSuccess: () => {
      toast.success('Group updated');
      setEditOpen(false);
      qc.invalidateQueries({ queryKey: ['group', id] });
      qc.invalidateQueries({ queryKey: ['groups'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Update failed'),
  });

  const deleteMut = useMutation({
    mutationFn: () => apiFetch(`/groups/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Group deleted');
      qc.invalidateQueries({ queryKey: ['groups'] });
      router.replace('/groups');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Delete failed'),
  });

  if (isLoading || !group) {
    return <Skeleton className="h-96 w-full" />;
  }

  function toggleMember(memberId: string) {
    setSelectedIds((prev) =>
      prev.includes(memberId) ? prev.filter((x) => x !== memberId) : [...prev, memberId],
    );
  }

  return (
    <div className="space-y-6">
      <div className="text-xs text-zinc-500">
        <Link
          href="/groups"
          className="inline-flex items-center gap-1 hover:text-zinc-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Groups
        </Link>
      </div>

      <PageHeader
        title={group.name}
        description={group.description || 'Student cohort'}
        actions={
          <>
            <Badge tone="indigo">
              <Users className="h-3 w-3" />
              {group.memberCount} members
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditName(group.name);
                setEditDesc(group.description);
                setEditOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5 text-rose-600" />
              Delete
            </Button>
            <Button size="sm" onClick={() => setAddModalOpen(true)}>
              <UserPlus className="h-4 w-4" />
              Add Students
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search member email..."
          className="w-full sm:w-64"
        />

        {selectedIds.length > 0 && (
          <Button
            variant="danger"
            size="sm"
            loading={removeMut.isPending}
            onClick={() => removeMut.mutate(selectedIds)}
          >
            Remove Selected ({selectedIds.length})
          </Button>
        )}
      </div>

      {loadingMembers ? (
        <Skeleton className="h-64 w-full" />
      ) : !membersData || membersData.items.length === 0 ? (
        <EmptyState
          title="No members in this group"
          description="Add student emails separated by spaces or newlines."
          action={
            <Button onClick={() => setAddModalOpen(true)}>Add Students</Button>
          }
        />
      ) : (
        <>
          <TableWrapper>
            <thead>
              <tr>
                <Th className="w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all members on page"
                    checked={
                      membersData.items.length > 0 &&
                      membersData.items.every((m) => selectedIds.includes(m.id))
                    }
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds(membersData.items.map((m) => m.id));
                      } else {
                        setSelectedIds([]);
                      }
                    }}
                  />
                </Th>
                <Th>Student Email</Th>
                <Th>Added On</Th>
                <Th className="text-right">Action</Th>
              </tr>
            </thead>
            <tbody>
              {membersData.items.map((m) => (
                <tr key={m.id} className="h-12 hover:bg-zinc-50">
                  <Td>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(m.id)}
                      onChange={() => toggleMember(m.id)}
                    />
                  </Td>
                  <Td>
                    <Link
                      href={`/students/${m.studentId}`}
                      className="font-medium text-zinc-900 hover:text-indigo-600"
                    >
                      {m.email}
                    </Link>
                  </Td>
                  <Td className="text-xs text-zinc-500">{formatDateTime(m.addedAt)}</Td>
                  <Td className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeMut.mutate([m.id])}
                    >
                      Remove
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrapper>
          <Pagination meta={membersData.meta} onPageChange={setPage} />
        </>
      )}

      {/* Add Members Modal */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent title="Bulk Add Students" className="max-w-xl">
          <div className="space-y-4">
            <EmailPreviewInput
              value={addEmails}
              onChange={setAddEmails}
              groupId={id}
              rows={6}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAddModalOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={!addEmails.trim()}
                loading={addMut.isPending}
                onClick={() => addMut.mutate(addEmails)}
              >
                Add Valid Students
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Group Modal */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent title="Edit Group">
          <div className="space-y-4">
            <div>
              <Label>Group Name</Label>
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea
                rows={2}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button loading={updateMut.isPending} onClick={() => updateMut.mutate()}>
                Save
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete Group"
        description={`Are you sure you want to delete "${group.name}"? Historical quiz assignments and attempts will remain intact.`}
        confirmLabel="Delete Group"
        variant="danger"
        loading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutate()}
      />
    </div>
  );
}
