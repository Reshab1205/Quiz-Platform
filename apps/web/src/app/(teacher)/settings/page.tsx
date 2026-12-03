'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader, Skeleton } from '@/components/ui/common';
import { Input, Label } from '@/components/ui/input';
import { ApiError, apiFetch, useMe } from '@/lib/api';
import { TeacherProfile } from '@/lib/types';

function ProfileForm({ me }: { me: TeacherProfile }) {
  const qc = useQueryClient();
  const [name, setName] = React.useState(me.name);
  const [timezone, setTimezone] = React.useState(me.timezone);
  const [savingProfile, setSavingProfile] = React.useState(false);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ name, timezone }),
      });
      await qc.invalidateQueries({ queryKey: ['auth', 'me'] });
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Update failed');
    } finally {
      setSavingProfile(false);
    }
  }

  return (
    <form onSubmit={saveProfile} className="space-y-4">
      <div>
        <Label>Email</Label>
        <Input value={me.email} disabled />
      </div>
      <div>
        <Label>Full Name</Label>
        <Input required value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <Label>Timezone</Label>
        <Input
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          placeholder="UTC"
        />
      </div>
      <Button type="submit" loading={savingProfile}>
        Save Profile
      </Button>
    </form>
  );
}

export default function SettingsPage() {
  const { data: me } = useMe();
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [savingPassword, setSavingPassword] = React.useState(false);

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setSavingPassword(true);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      toast.success('Password updated');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Password change failed');
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your teacher profile, timezone, and account security."
      />

      <Card>
        <h2 className="mb-4 text-sm font-semibold text-zinc-900">Profile</h2>
        {me ? <ProfileForm key={me.id} me={me} /> : <Skeleton className="h-44 w-full" />}
      </Card>

      <Card>
        <h2 className="mb-4 text-sm font-semibold text-zinc-900">Change Password</h2>
        <form onSubmit={savePassword} className="space-y-4">
          <div>
            <Label>Current Password</Label>
            <Input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div>
            <Label>New Password (min 8 chars)</Label>
            <Input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <Button type="submit" loading={savingPassword}>
            Update Password
          </Button>
        </form>
      </Card>
    </div>
  );
}
