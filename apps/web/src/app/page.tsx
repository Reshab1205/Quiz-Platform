'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowRight, FileSpreadsheet, ShieldCheck, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export default function HomePage() {
  const router = useRouter();
  const [code, setCode] = useState('');

  function handleOpenQuiz(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/q/${cleaned}`);
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white">
              Q
            </span>
            <span className="text-sm font-semibold tracking-tight">QuizMaster</span>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/login">
              <Button variant="outline" size="sm">
                Teacher Sign In
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl">
            Enterprise Assessment &amp; Quiz Platform
          </h1>
          <p className="mt-3 text-base text-zinc-600">
            Generate validated quizzes directly from Excel question banks, assign cohorts in
            bulk, and deliver reliable, server-timed assessments.
          </p>
        </div>

        <div className="mx-auto mt-10 grid max-w-3xl gap-6 md:grid-cols-2">
          <Card>
            <h2 className="text-base font-semibold text-zinc-900">Student Assessment</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Enter your quiz access code to verify assignment and begin your session.
            </p>
            <form onSubmit={handleOpenQuiz} className="mt-4 flex gap-2">
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Enter access code (e.g. X7K9M2P4QW)"
                className="font-mono uppercase"
              />
              <Button type="submit">
                Open
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </Card>

          <Card>
            <h2 className="text-base font-semibold text-zinc-900">Teacher Console</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Upload Excel workbooks, manage student groups, and export analytics reports.
            </p>
            <div className="mt-4 flex gap-2">
              <Link href="/login" className="flex-1">
                <Button className="w-full">Sign In</Button>
              </Link>
              <Link href="/register">
                <Button variant="outline">Create Account</Button>
              </Link>
            </div>
          </Card>
        </div>

        <div className="mx-auto mt-12 grid max-w-4xl gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <FileSpreadsheet className="h-5 w-5 text-indigo-600" />
            <h3 className="mt-3 text-sm font-medium text-zinc-900">Excel Quiz Engine</h3>
            <p className="mt-1 text-xs text-zinc-500">
              Multi-sheet validation, duplicate hashing, downloadable error reports, and instant preview.
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <Users className="h-5 w-5 text-indigo-600" />
            <h3 className="mt-3 text-sm font-medium text-zinc-900">Batch Cohorts</h3>
            <p className="mt-1 text-xs text-zinc-500">
              Paste space-separated or multiline emails to build groups with snapshot-safe assignments.
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            <h3 className="mt-3 text-sm font-medium text-zinc-900">Authoritative Timing</h3>
            <p className="mt-1 text-xs text-zinc-500">
              Server-enforced deadlines, autosave with offline recovery, and zero answer-key exposure.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
