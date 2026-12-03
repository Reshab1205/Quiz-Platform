'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { EmailPreviewInput } from '@/components/email-preview-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/common';
import { Input, Label, Textarea } from '@/components/ui/input';
import { ApiError, apiFetch } from '@/lib/api';

export default function CreateGroupPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [emails, setEmails] = useState('');
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{
        group: { id: string; name: string };
        importStats: { added: number; invalid: number; duplicates: number };
      }>('/groups', {
        method: 'POST',
        body: JSON.stringify({ name, description, emails }),
      });
      toast.success(
        `Group "${res.group.name}" created with ${res.importStats.added} member(s)`,
      );
      qc.invalidateQueries({ queryKey: ['groups'] });
      router.push(`/groups/${res.group.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to create group');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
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
        title="Create Student Group"
        description="Define a cohort and bulk-add students with whitespace-separated emails."
      />

      <Card>
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <Label htmlFor="group-name">Group Name</Label>
            <Input
              id="group-name"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="MERN_BATCH_01"
            />
          </div>

          <div>
            <Label htmlFor="group-desc">Description</Label>
            <Textarea
              id="group-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Evening full-stack engineering cohort"
            />
          </div>

          <EmailPreviewInput
            value={emails}
            onChange={setEmails}
            rows={6}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Link href="/groups">
              <Button variant="outline">Cancel</Button>
            </Link>
            <Button type="submit" loading={saving}>
              Create Group
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
