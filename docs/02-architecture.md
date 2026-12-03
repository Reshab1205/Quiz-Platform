# QuizMaster — System Architecture (MongoDB & Mongoose)

**Last Updated:** 2026-12-03  
**Architecture Style:** Modular Monolith (`npm` workspaces monorepo)

---

## 1. High-Level Architecture

- **`apps/api` (NestJS 11, TypeScript 5.9, Port `4000`, `/api/v1`):** REST API using Mongoose 8 (`MongoDB` Atlas replica set), `ExcelJS` + `JSZip` for OpenXML normalization and workbook generation, `bcryptjs` (cost 12) for teacher passwords, `@nestjs/jwt`, and `@nestjs/throttler`.
- **`apps/web` (Next.js 16.5 App Router, React 19, Tailwind CSS v4, Port `3000`):** Teacher SaaS console and isolated distraction-free Student exam runner. `next.config.ts` proxies `/api/:path*` to `${API_URL || 'http://localhost:4000'}/api/:path*` so cookies stay strictly first-party (`SameSite=Lax`, `httpOnly`) without CORS.
- **No Redis / No Microservices:** Synchronous Excel parsing handles up to 5,000 rows (`10 MB`), and an in-process `30s` sweeper (`setInterval`, disabled in `NODE_ENV=test`) plus lazy finalization handles expired attempts via atomic MongoDB conditional updates.

```mermaid
flowchart LR
    B["Teacher & Student Browsers"] -->|"Same-Origin HTTPS/HTTP"| W["apps/web Next.js App Router"]
    W -->|"Next.js Rewrite /api/*"| A["apps/api NestJS /api/v1"]
    A -->|"Mongoose ODM (Transactions)"| M["MongoDB Atlas Replica Set"]
    A -->|"Original .xlsx + Reports"| S["Local Storage (STORAGE_DIR/imports)"]
```

---

## 2. Backend Modules (`apps/api/src`)

| Module | Responsibility |
|---|---|
| `config` | Environment validation (`MONGODB_URI`, `MONGODB_DB_NAME`, `JWT_SECRET`, upload & throttle limits) |
| `database` | `MongooseModule.forRootAsync` with redacted connection error logging |
| `common` | Response envelope (`{ data, meta? }`), global `AllExceptionsFilter`, `ParseObjectIdPipe`, `OriginGuard`, `ProxyAwareThrottlerGuard`, `parseEmails`, `QuestionTypeRegistry` |
| `audit` | Append-only `auditLogs` recording logins, Excel imports, quiz lifecycle, assignments, revocations, student access, submissions, and exports |
| `auth` | Teacher register/login/logout/profile/password change, `tokenVersion` revocation, 5-failure lockout, `TeacherAuthGuard` |
| `excel-import` | `ExcelParserService` (OpenXML `x:` prefix & `/xl/tables/` rel normalizer + multi-sheet/row validator + SHA-256 deduplication), validation report `.xlsx` generator, transactional quiz creation |
| `groups` & `students` | Per-teacher student roster, whitespace-only bulk email parser (`spaces`/`tabs`/`newlines`), soft-delete groups, bulk add/remove |
| `quizzes` | Quiz configuration, derived states (`draft`, `scheduled`, `live`, `completed`, `archived`), `DRAFT`-only question edits, publish/archive/release |
| `assignments` | Combined group snapshot + direct email assignment preview & upsert, duplicate prevention, pre-attempt revocation |
| `student-access` | Email-based assignment check, `qm_student` session cookie scoped per quiz path, atomic attempt start, `clientSeq`-guarded autosave, idempotent submit, 30s expiry sweeper, visibility-gated results |
| `analytics` | Dashboard KPIs, best-attempt quiz analytics, question accuracy breakdown, MongoDB aggregation reports, 3-sheet Excel export |

---

## 3. MongoDB Collections & Indexes

| Collection | Key Fields | Indexes |
|---|---|---|
| `teachers` | `email`, `name`, `passwordHash` (`select: false`), `timezone`, `tokenVersion`, `failedLoginCount`, `lockedUntil` | `email` (unique) |
| `students` | `teacherId`, `email`, `name` | `{ teacherId: 1, email: 1 }` (unique) |
| `groups` | `teacherId`, `name`, `nameLower`, `description`, `memberCount`, `isDeleted`, `deletedAt` | `{ teacherId: 1, nameLower: 1 }` (unique partial `isDeleted: false`); `{ teacherId: 1, isDeleted: 1, createdAt: -1 }` |
| `groupMembers` | `teacherId`, `groupId`, `studentId`, `email` | `{ groupId: 1, email: 1 }` (unique); `{ teacherId: 1, email: 1 }` |
| `quizzes` | config fields, `accessCode`, `status`, `totalMarks`, `questionCount`, `importId`, `assignedGroups[]`, `publishedAt`, `resultsReleasedAt`, `isDeleted` | `accessCode` (unique); `{ teacherId: 1, isDeleted: 1, status: 1, startAt: -1 }` |
| `questions` | `quizId`, `teacherId`, `position`, `type`, `title`, `prompt`, `options[]`, `answerKey[]` (`select: false`), `marks`, `negativeMarks`, `difficulty`, `tags[]`, `courseOutcome`, `bloomLevel`, `topic`, `contentHash`, `source` | `{ quizId: 1, contentHash: 1 }` (unique); `{ quizId: 1, position: 1 }`; `{ teacherId: 1, contentHash: 1 }` |
| `quizAssignments` | `teacherId`, `quizId`, `studentId`, `email`, `sources[]`, `status`, `revokedAt`, `attemptsUsed`, `activeAttemptId` | `{ quizId: 1, email: 1 }` (unique); `{ teacherId: 1, quizId: 1, status: 1 }` |
| `quizAttempts` | `teacherId`, `quizId`, `assignmentId`, `email`, `attemptNo`, `status`, `startedAt`, `deadlineAt`, `submittedAt`, `submissionType` | `{ assignmentId: 1, attemptNo: 1 }` (unique); `{ assignmentId: 1 }` (unique partial `status: 'IN_PROGRESS'`); `{ status: 1, deadlineAt: 1 }`; `{ quizId: 1, status: 1 }` |
| `studentAnswers` | `attemptId`, `quizId`, `questionId`, `selectedOptions[]`, `markedForReview`, `visited`, `clientSeq`, `isCorrect`, `awardedMarks`, `graded` | `{ attemptId: 1, questionId: 1 }` (unique); `{ quizId: 1, graded: 1, questionId: 1 }` |
| `quizResults` | `attemptId`, `teacherId`, `quizId`, `assignmentId`, `email`, `totalMarks`, `obtainedMarks`, `percentage`, `passed`, `correct`, `incorrect`, `unanswered`, `timeTakenSeconds`, `submittedAt` | `attemptId` (unique); `{ quizId: 1, assignmentId: 1 }`; `{ teacherId: 1, submittedAt: -1 }` |
| `excelImports` | `teacherId`, `originalFilename`, `storedPath`, `sha256`, `sizeBytes`, `status`, `headers[]`, `sheets[]`, `summary`, `quizId` | `{ teacherId: 1, createdAt: -1 }` |
| `excelImportRows` | `importId`, `sheet`, `rowNumber`, `status`, `raw`, `normalized`, `errors[]`, `warnings[]`, `contentHash`, `duplicateOf` | `{ importId: 1, status: 1, rowNumber: 1 }` |
| `studentSessions` | `tokenHash`, `quizId`, `assignmentId`, `email`, `expiresAt`, `ip`, `userAgent` | `tokenHash` (unique); `expiresAt` (TTL `expireAfterSeconds: 0`) |
| `auditLogs` | `actorType`, `actorId`, `teacherId`, `action`, `resource`, `resourceId`, `meta`, `ip` | `{ teacherId: 1, createdAt: -1 }` |

---

## 4. Security Model & Documented Limitation

- **Backend-Enforced Authorization:** Every teacher route requires `TeacherAuthGuard` (`qm_teacher` cookie + `tokenVersion` check) and scopes queries by `teacherId` (returning `404` for other teachers' IDs). Every student route requires `StudentSessionGuard` (`qm_student` cookie bound to `(quizId, assignmentId)` and re-validating `assignment.status === 'ACTIVE'`).
- **Zero Answer-Key Exposure:** `Question.answerKey` uses `select: false` and `QuestionTypeRegistry.toStudentView` strips all answer keys and grading fields from student endpoints. Per-question review is only returned when `showCorrectAnswers` is enabled **and** `now > quiz.endAt`.
- **Server-Authoritative Timer & Idempotent Grading:** `deadlineAt = min(startedAt + durationMinutes, quiz.endAt)` is computed on the server. Submissions execute an atomic `findOneAndUpdate({ status: 'IN_PROGRESS' })` inside a MongoDB transaction.
- **Important Security Limitation (No Email OTP / Verification):** Per project configuration, student access uses email-based assignment authorization without OTP or email verification. **Knowledge of an assigned student's email address and quiz access code is sufficient to authenticate as that student; this mechanism does not prove ownership of the email inbox.** Rate limiting (`AccessThrottlerGuard`) and non-guessable 10-character `accessCode` values mitigate brute-force enumeration, while audit logs record client IP and user-agent metadata.
