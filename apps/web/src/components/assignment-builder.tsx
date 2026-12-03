'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SearchInput, Skeleton } from '@/components/ui/common';
import { Label, Textarea } from '@/components/ui/input';
import { ApiError, apiFetch, apiFetchPaginated } from '@/lib/api';
import { AssignmentPreviewResult, Group } from '@/lib/types';
import { cn } from '@/lib/utils';

export function AssignmentBuilder({
  quizId,
  onAssigned,
  submitLabel = 'Assign Students',
}: {
  quizId: string;
  onAssigned?: (result: { totalTargeted: number; assignedNew: number }) => void;
  submitLabel?: string;
}) {
  const [groupSearch, setGroupSearch] = React.useState('');
  const [selectedGroupIds, setSelectedGroupIds] = React.useState<string[]>([]);
  const [emails, setEmails] = React.useState('');
  const [preview, setPreview] = React.useState<AssignmentPreviewResult | null>(null);
  const [previewing, setPreviewing] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const { data: groupsData, isLoading: loadingGroups } = useQuery({
    queryKey: ['groups', { search: groupSearch, limit: 100 }],
    queryFn: () => {
      const qs = new URLSearchParams({ page: '1', limit: '100' });
      if (groupSearch.trim()) qs.set('search', groupSearch.trim());
      return apiFetchPaginated<Group>(`/groups?${qs.toString()}`);
    },
  });

  const hasTarget = selectedGroupIds.length > 0 || Boolean(emails.trim());

  React.useEffect(() => {
    if (!hasTarget) {
      return;
    }
    const timer = setTimeout(async () => {
      setPreviewing(true);
      try {
        const res = await apiFetch<AssignmentPreviewResult>(
          `/quizzes/${quizId}/assignments/preview`,
          {
            method: 'POST',
            body: JSON.stringify({
              groupIds: selectedGroupIds,
              emails,
            }),
          },
        );
        setPreview(res);
      } catch {
        setPreview(null);
      } finally {
        setPreviewing(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [quizId, selectedGroupIds, emails, hasTarget]);

  const effectivePreview = hasTarget ? preview : null;

  function toggleGroup(id: string) {
    setSelectedGroupIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function handleAssign() {
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        totalTargeted: number;
        assignedNew: number;
        reactivated: number;
        alreadyActive: number;
      }>(`/quizzes/${quizId}/assignments`, {
        method: 'POST',
        body: JSON.stringify({
          groupIds: selectedGroupIds,
          emails,
        }),
      });
      toast.success(
        `Assigned ${res.totalTargeted} student(s) (${res.assignedNew} new)`,
      );
      onAssigned?.(res);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Assignment failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label className="mb-0">Option A: Assign Existing Groups</Label>
            <span className="text-xs text-zinc-500">
              {selectedGroupIds.length} selected
            </span>
          </div>
          <SearchInput
            value={groupSearch}
            onChange={setGroupSearch}
            placeholder="Search groups..."
          />
          {loadingGroups ? (
            <Skeleton className="h-48 w-full" />
          ) : !groupsData || groupsData.items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-500">
              No groups found. Create groups from the Groups tab or assign by email on the right.
            </div>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {groupsData.items.map((g) => {
                const selected = selectedGroupIds.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => toggleGroup(g.id)}
                    className={cn(
                      'flex w-full items-start justify-between rounded-lg border p-3 text-left transition-colors',
                      selected
                        ? 'border-indigo-500 bg-indigo-50/50'
                        : 'border-zinc-200 bg-white hover:bg-zinc-50',
                    )}
                  >
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-zinc-900">
                          {g.name}
                        </span>
                        <Badge tone="neutral">
                          <Users className="h-3 w-3" />
                          {g.memberCount}
                        </Badge>
                      </div>
                      {g.description && (
                        <p className="mt-0.5 truncate text-xs text-zinc-500">
                          {g.description}
                        </p>
                      )}
                    </div>
                    <span
                      className={cn(
                        'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                        selected
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-zinc-300 bg-white',
                      )}
                    >
                      {selected && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <Label className="mb-0">Option B: Direct Email Assignment</Label>
          <Textarea
            rows={8}
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            placeholder={'student1@gmail.com student2@gmail.com\nstudent3@gmail.com'}
            className="font-mono text-xs"
          />
          <p className="text-xs text-zinc-500">
            Paste multiple emails separated by spaces or newlines. Groups and direct emails can
            be combined without creating duplicates.
          </p>
        </div>
      </div>

      {previewing && (
        <p className="text-xs text-zinc-400">Computing unique student preview…</p>
      )}

      {effectivePreview && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="indigo">
              Total Unique Students: {effectivePreview.totalUniqueStudents}
            </Badge>
            <Badge tone="emerald">New Assignments: {effectivePreview.newAssignments}</Badge>
            {effectivePreview.alreadyAssigned > 0 && (
              <Badge tone="neutral">
                Already Assigned: {effectivePreview.alreadyAssigned}
              </Badge>
            )}
            {effectivePreview.direct.duplicates.length > 0 && (
              <Badge tone="amber">
                Duplicate Inputs: {effectivePreview.direct.duplicates.length}
              </Badge>
            )}
            {effectivePreview.direct.invalid.length > 0 && (
              <Badge tone="rose">Invalid Emails: {effectivePreview.direct.invalid.length}</Badge>
            )}
          </div>

          {effectivePreview.direct.invalid.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
              <p className="font-medium mb-1">Invalid direct email tokens (ignored):</p>
              <div className="flex flex-wrap gap-2">
                {effectivePreview.direct.invalid.slice(0, 15).map((item, idx) => (
                  <code key={idx} className="rounded bg-white px-1.5 py-0.5 font-mono">
                    {item.value}
                  </code>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end">
        <Button
          onClick={handleAssign}
          loading={submitting}
          disabled={!effectivePreview || effectivePreview.totalUniqueStudents === 0}
        >
          {effectivePreview && effectivePreview.totalUniqueStudents > 0
            ? `Assign ${effectivePreview.totalUniqueStudents} Student(s)`
            : submitLabel}
        </Button>
      </div>
    </div>
  );
}
