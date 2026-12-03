'use client';

import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Label, Textarea } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { EmailPreviewResult } from '@/lib/types';

export function EmailPreviewInput({
  value,
  onChange,
  groupId,
  label = 'Student Emails (space or newline separated)',
  placeholder = 'student1@gmail.com student2@gmail.com\nstudent3@gmail.com',
  rows = 5,
  onPreviewChange,
}: {
  value: string;
  onChange: (val: string) => void;
  groupId?: string;
  label?: string;
  placeholder?: string;
  rows?: number;
  onPreviewChange?: (preview: EmailPreviewResult | null) => void;
}) {
  const [preview, setPreview] = React.useState<EmailPreviewResult | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!value.trim()) {
      onPreviewChange?.(null);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiFetch<EmailPreviewResult>('/groups/email-preview', {
          method: 'POST',
          body: JSON.stringify({ emails: value, ...(groupId ? { groupId } : {}) }),
        });
        setPreview(res);
        onPreviewChange?.(res);
      } catch {
        setPreview(null);
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [value, groupId, onPreviewChange]);

  const effectivePreview = value.trim() ? preview : null;

  return (
    <div className="space-y-2.5">
      <div>
        <Label>{label}</Label>
        <Textarea
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="font-mono text-xs"
        />
        <p className="mt-1 text-xs text-zinc-500">
          Separate emails with spaces, tabs, or newlines. Do not use commas or semicolons.
        </p>
      </div>

      {loading && <p className="text-xs text-zinc-400">Analyzing email addresses…</p>}

      {effectivePreview && (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge tone="emerald">Valid: {effectivePreview.valid.length}</Badge>
            {groupId && effectivePreview.newMembers !== undefined && (
              <Badge tone="indigo">New: {effectivePreview.newMembers.length}</Badge>
            )}
            {groupId && effectivePreview.existingMembers !== undefined && effectivePreview.existingMembers.length > 0 && (
              <Badge tone="neutral">Already member: {effectivePreview.existingMembers.length}</Badge>
            )}
            {effectivePreview.duplicates.length > 0 && (
              <Badge tone="amber">Duplicates removed: {effectivePreview.duplicates.length}</Badge>
            )}
            {effectivePreview.invalid.length > 0 && (
              <Badge tone="rose">Invalid: {effectivePreview.invalid.length}</Badge>
            )}
          </div>

          {effectivePreview.invalid.length > 0 && (
            <div className="max-h-28 overflow-y-auto rounded border border-rose-200 bg-rose-50/80 p-2 text-xs text-rose-700">
              <p className="font-medium mb-1">Invalid entries (will be skipped):</p>
              <ul className="space-y-0.5">
                {effectivePreview.invalid.slice(0, 20).map((item, idx) => (
                  <li key={idx}>
                    <code className="font-mono">{item.value}</code> — {item.reason}
                  </li>
                ))}
                {effectivePreview.invalid.length > 20 && (
                  <li>…and {effectivePreview.invalid.length - 20} more</li>
                )}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
