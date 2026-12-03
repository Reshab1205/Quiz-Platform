'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { AssignmentBuilder } from '@/components/assignment-builder';
import { Badge, QuizStateBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, TableWrapper, Td, Th } from '@/components/ui/card';
import {
  PageHeader,
  Pagination,
  Skeleton,
  StatCard,
} from '@/components/ui/common';
import { Stepper } from '@/components/ui/confirm-dialog';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { ApiError, apiFetch, apiFetchPaginated, downloadBlob } from '@/lib/api';
import { ExcelImport, ImportRow, Quiz, TeacherQuestion } from '@/lib/types';
import { cn, toLocalInputValue } from '@/lib/utils';

const WIZARD_STEPS = [
  { number: 1, label: 'Upload Excel' },
  { number: 2, label: 'Analyze' },
  { number: 3, label: 'Validate' },
  { number: 4, label: 'Preview' },
  { number: 5, label: 'Configure' },
  { number: 6, label: 'Assign' },
  { number: 7, label: 'Publish' },
];

function CreateQuizWizardInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qc = useQueryClient();

  const importId = searchParams.get('importId') || '';
  const quizId = searchParams.get('quizId') || '';
  const rawStep = Number(searchParams.get('step') || '1');
  const step = Math.min(7, Math.max(1, Number.isFinite(rawStep) ? rawStep : 1));

  const [uploading, setUploading] = React.useState(false);
  const [dragActive, setDragActive] = React.useState(false);
  const [rowStatusFilter, setRowStatusFilter] = React.useState<string>('INVALID');
  const [rowsPage, setRowsPage] = React.useState(1);
  const [previewPage, setPreviewPage] = React.useState(1);
  const [confirmTitleOverride, setConfirmTitleOverride] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [publishing, setPublishing] = React.useState(false);

  function goToStep(nextStep: number, params: { importId?: string; quizId?: string } = {}) {
    const qs = new URLSearchParams();
    const imp = params.importId ?? importId;
    const qz = params.quizId ?? quizId;
    if (imp) qs.set('importId', imp);
    if (qz) qs.set('quizId', qz);
    qs.set('step', String(nextStep));
    router.replace(`/quizzes/new?${qs.toString()}`);
  }

  const { data: importData, isLoading: loadingImport } = useQuery({
    queryKey: ['import', importId],
    queryFn: () => apiFetch<ExcelImport>(`/imports/${importId}`),
    enabled: Boolean(importId),
  });

  const confirmTitle =
    confirmTitleOverride ??
    (importData
      ? importData.originalFilename.replace(/\.xlsx$/i, '').replace(/_/g, ' ')
      : '');

  const { data: importRowsData, isLoading: loadingImportRows } = useQuery({
    queryKey: ['import-rows', importId, rowStatusFilter, rowsPage],
    queryFn: () =>
      apiFetchPaginated<ImportRow>(
        `/imports/${importId}/rows?status=${rowStatusFilter}&page=${rowsPage}&limit=15`,
      ),
    enabled: Boolean(importId) && step === 3,
  });

  const { data: validPreviewData, isLoading: loadingValidPreview } = useQuery({
    queryKey: ['import-valid-preview', importId, previewPage],
    queryFn: () =>
      apiFetchPaginated<ImportRow>(
        `/imports/${importId}/rows?status=VALID&page=${previewPage}&limit=10`,
      ),
    enabled: Boolean(importId) && step === 4 && !quizId,
  });

  const { data: quizData, refetch: refetchQuiz } = useQuery({
    queryKey: ['quiz', quizId],
    queryFn: () => apiFetch<Quiz>(`/quizzes/${quizId}`),
    enabled: Boolean(quizId),
  });

  const { data: quizQuestionsData } = useQuery({
    queryKey: ['quiz-questions', quizId, previewPage],
    queryFn: () =>
      apiFetchPaginated<TeacherQuestion>(
        `/quizzes/${quizId}/questions?page=${previewPage}&limit=10`,
      ),
    enabled: Boolean(quizId) && step === 4,
  });

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    goToStep(2);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch<ExcelImport>('/imports', {
        method: 'POST',
        body: form,
      });
      toast.success(`Analyzed ${res.summary.totalRecords} question rows`);
      goToStep(3, { importId: res.id });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Excel upload failed');
      goToStep(1);
    } finally {
      setUploading(false);
    }
  }

  async function handleConfirmImport() {
    if (!importData) return;
    if (quizId) {
      goToStep(5);
      return;
    }
    setConfirming(true);
    try {
      const res = await apiFetch<{ quizId: string }>(`/imports/${importData.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ title: confirmTitle.trim() || undefined }),
      });
      toast.success('Draft quiz generated from validated questions');
      qc.invalidateQueries({ queryKey: ['quizzes'] });
      goToStep(5, { importId: importData.id, quizId: res.quizId });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to create quiz');
    } finally {
      setConfirming(false);
    }
  }

  async function handlePublish() {
    if (!quizId) return;
    setPublishing(true);
    try {
      await apiFetch(`/quizzes/${quizId}/publish`, { method: 'POST' });
      await refetchQuiz();
      qc.invalidateQueries({ queryKey: ['quizzes'] });
      toast.success('Quiz published');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to publish quiz');
    } finally {
      setPublishing(false);
    }
  }

  const shareUrl =
    typeof window !== 'undefined' && quizData
      ? `${window.location.origin}/q/${quizData.accessCode}`
      : '';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Quiz from Excel"
        description="Upload an Excel question bank, inspect validation results, configure settings, and assign students."
      />

      <Stepper
        steps={WIZARD_STEPS}
        currentStep={step}
        onStepClick={(s) => {
          if (s === 1 && !quizId) goToStep(1, { importId: '' });
          else if (s >= 3 && s <= 4 && importId) goToStep(s);
          else if (s >= 5 && quizId) goToStep(s);
        }}
      />

      {/* STEP 1: Upload Excel */}
      {step === 1 && (
        <Card>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleFileUpload(e.dataTransfer.files?.[0]);
            }}
            className={cn(
              'flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-16 text-center transition-colors',
              dragActive ? 'border-indigo-500 bg-indigo-50/40' : 'border-zinc-200 bg-zinc-50/40',
            )}
          >
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Upload className="h-6 w-6" />
            </div>
            <h2 className="text-base font-semibold text-zinc-900">
              Upload Question Bank (.xlsx)
            </h2>
            <p className="mt-1 max-w-md text-sm text-zinc-500">
              Drag and drop your Excel workbook here, or browse to select a file. All
              worksheets will be scanned and validated without silently discarding any records.
            </p>
            <label className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
              <FileSpreadsheet className="h-4 w-4" />
              Select Excel File
              <input
                type="file"
                accept=".xlsx"
                className="sr-only"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
            </label>
          </div>
        </Card>
      )}

      {/* STEP 2: Analyzing */}
      {step === 2 && (
        <Card className="py-16 text-center">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          <h2 className="text-base font-semibold text-zinc-900">
            Analyzing Excel Workbook…
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Scanning worksheets, validating columns, checking duplicate hashes, and computing distributions.
          </p>
          {!uploading && importId && (
            <Button className="mt-4" onClick={() => goToStep(3)}>
              View Validation Report
            </Button>
          )}
        </Card>
      )}

      {/* STEP 3: Validate */}
      {step === 3 && (
        <div className="space-y-6">
          {loadingImport || !importData ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                <StatCard label="Total Records" value={importData.summary.totalRecords} />
                <StatCard label="Valid" value={importData.summary.valid} />
                <StatCard label="Invalid" value={importData.summary.invalid} />
                <StatCard label="Duplicates" value={importData.summary.duplicate} />
                <StatCard label="Blank Rows" value={importData.summary.blankRows} />
                <StatCard label="Total Marks" value={importData.summary.totalMarks} />
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <h3 className="text-sm font-semibold text-zinc-900 mb-3">
                    Difficulty Distribution
                  </h3>
                  <div className="space-y-2.5">
                    {Object.entries(importData.summary.difficultyDistribution || {}).map(
                      ([diff, count]) => {
                        const pct = importData.summary.valid
                          ? Math.round((count / importData.summary.valid) * 100)
                          : 0;
                        return (
                          <div key={diff} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="font-medium text-zinc-700">{diff}</span>
                              <span className="font-mono text-zinc-500">
                                {count} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-zinc-100">
                              <div
                                className="h-full rounded-full bg-indigo-600"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      },
                    )}
                  </div>
                </Card>

                <Card>
                  <h3 className="text-sm font-semibold text-zinc-900 mb-3">
                    Topic Distribution
                  </h3>
                  <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                    {Object.entries(importData.summary.topicDistribution || {})
                      .sort((a, b) => b[1] - a[1])
                      .map(([topic, count]) => (
                        <div
                          key={topic}
                          className="flex items-center justify-between text-xs"
                        >
                          <span className="truncate pr-2 text-zinc-700">{topic}</span>
                          <Badge tone="neutral">{count}</Badge>
                        </div>
                      ))}
                  </div>
                </Card>
              </div>

              <Card>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900">
                      Worksheets &amp; Validation Issues
                    </h3>
                    <p className="text-xs text-zinc-500">
                      Source: {importData.originalFilename}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        downloadBlob(
                          `/imports/${importData.id}/report`,
                          'validation_report.xlsx',
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Validation Report
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        downloadBlob(
                          `/imports/${importData.id}/original`,
                          importData.originalFilename,
                        )
                      }
                    >
                      Download Original
                    </Button>
                  </div>
                </div>

                <div className="mb-4 flex flex-wrap gap-2">
                  {importData.sheets.map((s) => (
                    <div
                      key={s.name}
                      className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs"
                    >
                      <span className="font-medium text-zinc-800">{s.name}</span>
                      {s.status === 'SKIPPED_NO_HEADER' ? (
                        <Badge tone="amber">
                          <AlertTriangle className="h-3 w-3" />
                          Skipped (missing required headers)
                        </Badge>
                      ) : (
                        <Badge tone="emerald">
                          {s.validRows}/{s.totalRows} valid
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mb-3 flex gap-1">
                  {['INVALID', 'DUPLICATE', 'WARNINGS', 'VALID'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setRowStatusFilter(st);
                        setRowsPage(1);
                      }}
                      className={cn(
                        'rounded-md px-2.5 py-1 text-xs font-medium',
                        rowStatusFilter === st
                          ? 'bg-zinc-900 text-white'
                          : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200',
                      )}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                {loadingImportRows ? (
                  <Skeleton className="h-32 w-full" />
                ) : !importRowsData || importRowsData.items.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-500">
                    No rows matching filter &ldquo;{rowStatusFilter}&rdquo;.
                  </p>
                ) : (
                  <>
                    <TableWrapper>
                      <thead>
                        <tr>
                          <Th>Sheet / Row</Th>
                          <Th>Status</Th>
                          <Th>Question</Th>
                          <Th>Errors &amp; Warnings</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {importRowsData.items.map((r) => (
                          <tr key={r.id} className="h-12">
                            <Td className="font-mono text-xs">
                              {r.sheet} #{r.rowNumber}
                            </Td>
                            <Td>
                              <Badge
                                tone={
                                  r.status === 'VALID'
                                    ? 'emerald'
                                    : r.status === 'DUPLICATE'
                                      ? 'amber'
                                      : 'rose'
                                }
                              >
                                {r.status}
                              </Badge>
                            </Td>
                            <Td className="max-w-xs truncate text-xs">
                              {r.raw?.['Question Description'] || r.raw?.['Title'] || '—'}
                            </Td>
                            <Td className="text-xs">
                              {r.errors.map((e, i) => (
                                <div key={i} className="text-rose-700">
                                  [{e.code}] {e.message}
                                </div>
                              ))}
                              {r.warnings.map((w, i) => (
                                <div key={i} className="text-amber-700">
                                  [{w.code}] {w.message}
                                </div>
                              ))}
                              {r.errors.length === 0 && r.warnings.length === 0 && '—'}
                            </Td>
                          </tr>
                        ))}
                      </tbody>
                    </TableWrapper>
                    <Pagination meta={importRowsData.meta} onPageChange={setRowsPage} />
                  </>
                )}
              </Card>

              <div className="flex items-center justify-between">
                <Button
                  variant="outline"
                  onClick={() => goToStep(1, { importId: '', quizId: '' })}
                >
                  Upload Different File
                </Button>
                <Button
                  disabled={importData.summary.valid === 0}
                  onClick={() => {
                    setPreviewPage(1);
                    goToStep(4);
                  }}
                >
                  Preview {importData.summary.valid} Valid Questions
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* STEP 4: Preview & Confirm */}
      {step === 4 && importData && (
        <div className="space-y-6">
          <Card>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1 max-w-md">
                <Label htmlFor="quiz-title-confirm">Quiz Title</Label>
                <Input
                  id="quiz-title-confirm"
                  value={confirmTitle}
                  onChange={(e) => setConfirmTitleOverride(e.target.value)}
                  placeholder="Enter quiz title"
                />
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" onClick={() => goToStep(3)}>
                  Back to Validation
                </Button>
                <Button onClick={handleConfirmImport} loading={confirming}>
                  {quizId
                    ? 'Continue to Configure'
                    : `Create Quiz from ${importData.summary.valid} Valid Questions`}
                </Button>
              </div>
            </div>
          </Card>

          {loadingValidPreview ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <div className="space-y-3">
              {(quizId
                ? quizQuestionsData?.items.map((q) => ({
                    id: q.id,
                    title: q.title,
                    prompt: q.prompt,
                    options: q.options,
                    answerKey: q.answerKey,
                    marks: q.marks,
                    difficulty: q.difficulty,
                    courseOutcome: q.courseOutcome,
                    bloomLevel: q.bloomLevel,
                    topic: q.topic,
                    position: q.position,
                  }))
                : validPreviewData?.items.map((r, idx) => ({
                    id: r.id,
                    position: (previewPage - 1) * 10 + idx + 1,
                    title: r.normalized?.title || '',
                    prompt: r.normalized?.prompt || '',
                    options: r.normalized?.options || [],
                    answerKey: r.normalized?.answerKey || [],
                    marks: r.normalized?.marks || 1,
                    difficulty: r.normalized?.difficulty || null,
                    courseOutcome: r.normalized?.courseOutcome || null,
                    bloomLevel: r.normalized?.bloomLevel || null,
                    topic: r.normalized?.topic || null,
                  }))
              )?.map((q) => (
                <Card key={q.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold text-zinc-500">
                      Q{q.position} · {q.title}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {q.difficulty && <Badge tone="neutral">{q.difficulty}</Badge>}
                      {q.courseOutcome && <Badge tone="indigo">{q.courseOutcome}</Badge>}
                      {q.bloomLevel && <Badge tone="violet">{q.bloomLevel}</Badge>}
                      <Badge tone="emerald">{q.marks} mark(s)</Badge>
                    </div>
                  </div>
                  <p className="text-sm font-medium text-zinc-900">{q.prompt}</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt) => {
                      const isCorrect = q.answerKey.includes(opt.index);
                      return (
                        <div
                          key={opt.index}
                          className={cn(
                            'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs',
                            isCorrect
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium'
                              : 'border-zinc-200 bg-zinc-50/50 text-zinc-700',
                          )}
                        >
                          <span className="font-mono font-semibold">{opt.index}.</span>
                          <span>{opt.text}</span>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              ))}

              <Pagination
                meta={quizId ? quizQuestionsData?.meta : validPreviewData?.meta}
                onPageChange={setPreviewPage}
              />
            </div>
          )}
        </div>
      )}

      {/* STEP 5: Configure Quiz */}
      {step === 5 && quizData && (
        <WizardConfigureCard
          key={`${quizData.id}-${quizData.updatedAt}`}
          quizData={quizData}
          onSaved={async () => {
            await refetchQuiz();
            goToStep(6);
          }}
        />
      )}

      {/* STEP 6: Assign Students */}
      {step === 6 && quizId && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">Assign Students</h2>
              <p className="text-xs text-zinc-500">
                Select existing student groups, paste space-separated emails, or combine both.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => goToStep(7)}>
              Skip / Continue to Publish
            </Button>
          </div>

          <AssignmentBuilder
            quizId={quizId}
            onAssigned={() => goToStep(7)}
          />
        </Card>
      )}

      {/* STEP 7: Review & Publish */}
      {step === 7 && quizData && (
        <Card className="space-y-6">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                {quizData.status === 'PUBLISHED' ? 'Quiz Published' : 'Review & Publish'}
              </h2>
              <p className="text-xs text-zinc-500">
                Verify settings before making this assessment accessible to assigned students.
              </p>
            </div>
            <QuizStateBadge state={quizData.derivedState} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Questions" value={quizData.questionCount} />
            <StatCard label="Total Marks" value={quizData.totalMarks} />
            <StatCard label="Duration" value={`${quizData.durationMinutes} min`} />
            <StatCard label="Max Attempts" value={quizData.maxAttempts} />
          </div>

          {quizData.status === 'PUBLISHED' ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Student Quiz Link Ready
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="flex-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 font-mono text-xs text-zinc-800">
                  {shareUrl}
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(shareUrl);
                    toast.success('Quiz link copied');
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Link
                </Button>
              </div>
              <div className="flex gap-2 pt-1">
                <Link href={`/quizzes/${quizData.id}`}>
                  <Button size="sm">Open Quiz Workspace</Button>
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => goToStep(6)}>
                Back to Assignment
              </Button>
              <Button onClick={handlePublish} loading={publishing}>
                Publish Quiz
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function WizardConfigureCard({
  quizData,
  onSaved,
}: {
  quizData: Quiz;
  onSaved: () => Promise<void>;
}) {
  const [savingConfig, setSavingConfig] = React.useState(false);
  const [cfg, setCfg] = React.useState({
    title: quizData.title,
    description: quizData.description,
    instructions: quizData.instructions,
    subject: quizData.subject,
    topic: quizData.topic,
    difficulty: quizData.difficulty,
    durationMinutes: quizData.durationMinutes,
    startAt: toLocalInputValue(quizData.startAt),
    endAt: toLocalInputValue(quizData.endAt),
    maxAttempts: quizData.maxAttempts,
    negativeMarking: quizData.negativeMarking,
    passPercentage: quizData.passPercentage,
    resultVisibility: quizData.resultVisibility,
    showCorrectAnswers: quizData.showCorrectAnswers,
  });

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await apiFetch(`/quizzes/${quizData.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...cfg,
          durationMinutes: Number(cfg.durationMinutes),
          maxAttempts: Number(cfg.maxAttempts),
          passPercentage: Number(cfg.passPercentage),
          startAt: new Date(cfg.startAt).toISOString(),
          endAt: new Date(cfg.endAt).toISOString(),
        }),
      });
      toast.success('Quiz configuration saved');
      await onSaved();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to save configuration');
    } finally {
      setSavingConfig(false);
    }
  }

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">Configure Quiz</h2>
          <p className="text-xs text-zinc-500">
            Set schedule window, duration, attempts, and result visibility.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="neutral">Total Marks: {quizData.totalMarks}</Badge>
          <QuizStateBadge state={quizData.derivedState} />
        </div>
      </div>

      <form onSubmit={handleSaveConfig} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label>Quiz Title</Label>
            <Input
              required
              value={cfg.title}
              onChange={(e) => setCfg({ ...cfg, title: e.target.value })}
            />
          </div>
          <div>
            <Label>Subject</Label>
            <Input
              value={cfg.subject}
              onChange={(e) => setCfg({ ...cfg, subject: e.target.value })}
            />
          </div>
          <div>
            <Label>Topic</Label>
            <Input
              value={cfg.topic}
              onChange={(e) => setCfg({ ...cfg, topic: e.target.value })}
            />
          </div>
          <div>
            <Label>Difficulty</Label>
            <Input
              value={cfg.difficulty}
              onChange={(e) => setCfg({ ...cfg, difficulty: e.target.value })}
            />
          </div>
        </div>

        <div>
          <Label>Description</Label>
          <Textarea
            rows={2}
            value={cfg.description}
            onChange={(e) => setCfg({ ...cfg, description: e.target.value })}
          />
        </div>

        <div>
          <Label>Instructions for Students</Label>
          <Textarea
            rows={3}
            value={cfg.instructions}
            onChange={(e) => setCfg({ ...cfg, instructions: e.target.value })}
            placeholder="Read all questions carefully before submitting."
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label>Duration (minutes)</Label>
            <Input
              type="number"
              min={1}
              max={600}
              required
              value={cfg.durationMinutes}
              onChange={(e) =>
                setCfg({ ...cfg, durationMinutes: Number(e.target.value) })
              }
            />
          </div>
          <div>
            <Label>Start Date &amp; Time</Label>
            <Input
              type="datetime-local"
              required
              value={cfg.startAt}
              onChange={(e) => setCfg({ ...cfg, startAt: e.target.value })}
            />
          </div>
          <div>
            <Label>End Date &amp; Time</Label>
            <Input
              type="datetime-local"
              required
              value={cfg.endAt}
              onChange={(e) => setCfg({ ...cfg, endAt: e.target.value })}
            />
          </div>
          <div>
            <Label>Max Attempts</Label>
            <Input
              type="number"
              min={1}
              max={10}
              required
              value={cfg.maxAttempts}
              onChange={(e) =>
                setCfg({ ...cfg, maxAttempts: Number(e.target.value) })
              }
            />
          </div>
          <div>
            <Label>Pass Percentage (%)</Label>
            <Input
              type="number"
              min={0}
              max={100}
              required
              value={cfg.passPercentage}
              onChange={(e) =>
                setCfg({ ...cfg, passPercentage: Number(e.target.value) })
              }
            />
          </div>
          <div>
            <Label>Result Visibility</Label>
            <Select
              value={cfg.resultVisibility}
              onChange={(e) =>
                setCfg({
                  ...cfg,
                  resultVisibility: e.target.value as Quiz['resultVisibility'],
                })
              }
            >
              <option value="IMMEDIATE">Immediate after submit</option>
              <option value="AFTER_QUIZ_ENDS">After quiz window ends</option>
              <option value="MANUAL_RELEASE">Manual teacher release</option>
              <option value="HIDDEN">Hidden from students</option>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="flex items-center gap-2 text-sm text-zinc-700">
            <input
              type="checkbox"
              checked={cfg.negativeMarking}
              onChange={(e) =>
                setCfg({ ...cfg, negativeMarking: e.target.checked })
              }
              className="h-4 w-4 rounded border-zinc-300 text-indigo-600"
            />
            Enable Negative Marking
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-700">
            <input
              type="checkbox"
              checked={cfg.showCorrectAnswers}
              onChange={(e) =>
                setCfg({ ...cfg, showCorrectAnswers: e.target.checked })
              }
              className="h-4 w-4 rounded border-zinc-300 text-indigo-600"
            />
            Show Correct Answers After Quiz Ends
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="submit" loading={savingConfig}>
            Save &amp; Continue to Assign
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default function CreateQuizWizardPage() {
  return (
    <React.Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <CreateQuizWizardInner />
    </React.Suspense>
  );
}
