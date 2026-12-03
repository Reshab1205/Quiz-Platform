# QuizMaster REST API Specification (`/api/v1`)

All responses use a consistent JSON envelope:
- Success: `{ "data": <payload>, "meta"?: { "page", "limit", "total", "totalPages" } }`
- Error: `{ "statusCode": <number>, "error": { "code": "<string>", "message": "<string>", "details"?: <any> } }`

---

## Health & Authentication

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | API health status |
| `POST` | `/api/v1/auth/register` | Public (throttled) | Teacher sign up (requires `ALLOW_TEACHER_SIGNUP=true`) |
| `POST` | `/api/v1/auth/login` | Public (throttled) | Teacher login; sets `httpOnly` cookie `qm_teacher`; locks after 5 failures |
| `POST` | `/api/v1/auth/logout` | Teacher | Increments `tokenVersion` and clears cookie |
| `GET` | `/api/v1/auth/me` | Teacher | Current teacher profile & timezone |
| `PATCH` | `/api/v1/auth/me` | Teacher | Update name and timezone |
| `POST` | `/api/v1/auth/change-password` | Teacher | Verify old password, update hash, rotate `tokenVersion` |

## Excel Imports

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/imports` | Teacher | Upload `.xlsx` (verified by magic bytes), parse all worksheets, detect duplicates, persist rows |
| `GET` | `/api/v1/imports/:id` | Teacher | Import metadata, sheet reports, summary distributions |
| `GET` | `/api/v1/imports/:id/rows` | Teacher | Paginated import rows filtered by `status=VALID\|INVALID\|DUPLICATE\|WARNINGS` |
| `GET` | `/api/v1/imports/:id/report` | Teacher | Download Excel validation report with `Status`, `Errors`, `Warnings` |
| `GET` | `/api/v1/imports/:id/original` | Teacher | Download preserved original `.xlsx` file |
| `POST` | `/api/v1/imports/:id/confirm` | Teacher | Transactionally create a `DRAFT` quiz and insert validated questions |

## Student Groups & Roster

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/groups/email-preview` | Teacher | Parse whitespace-separated emails and detect existing/duplicate/invalid tokens |
| `GET` | `/api/v1/groups` | Teacher | List non-deleted groups with search and pagination |
| `POST` | `/api/v1/groups` | Teacher | Create group with optional bulk initial members |
| `GET` | `/api/v1/groups/:id` | Teacher | Group details |
| `PATCH` | `/api/v1/groups/:id` | Teacher | Update group name/description |
| `DELETE` | `/api/v1/groups/:id` | Teacher | Soft-delete group without touching historical assignments or attempts |
| `GET` | `/api/v1/groups/:id/members` | Teacher | Search & paginate group members |
| `POST` | `/api/v1/groups/:id/members` | Teacher | Bulk add whitespace-separated student emails |
| `POST` | `/api/v1/groups/:id/members/remove` | Teacher | Bulk remove selected members from group |
| `GET` | `/api/v1/students` | Teacher | Search & paginate teacher's rostered students |
| `GET` | `/api/v1/students/:id` | Teacher | Student group memberships, assignments, and best quiz scores |

## Quizzes, Questions & Assignments

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/quizzes` | Teacher | List quizzes with search, derived state filter (`draft\|scheduled\|live\|completed\|archived`), pagination |
| `GET` | `/api/v1/quizzes/:id` | Teacher | Full quiz details |
| `PATCH` | `/api/v1/quizzes/:id` | Teacher | Update quiz configuration |
| `DELETE` | `/api/v1/quizzes/:id` | Teacher | Soft-delete quiz |
| `POST` | `/api/v1/quizzes/:id/publish` | Teacher | Publish quiz (`>= 1` question, valid future end window) |
| `POST` | `/api/v1/quizzes/:id/archive` | Teacher | Archive quiz |
| `POST` | `/api/v1/quizzes/:id/release-results` | Teacher | Release results when `resultVisibility=MANUAL_RELEASE` |
| `GET` | `/api/v1/quizzes/:id/questions` | Teacher | Paginated questions including `answerKey` |
| `PATCH` | `/api/v1/quizzes/:id/questions/:qid` | Teacher | Edit question (`DRAFT` quizzes only) |
| `DELETE` | `/api/v1/quizzes/:id/questions/:qid` | Teacher | Delete question (`DRAFT` quizzes only) |
| `POST` | `/api/v1/quizzes/:id/assignments/preview` | Teacher | Preview merged group + direct email assignments |
| `POST` | `/api/v1/quizzes/:id/assignments` | Teacher | Assign groups and/or direct emails with snapshot semantics |
| `GET` | `/api/v1/quizzes/:id/assignments` | Teacher | List assigned students with search, status, group filters |
| `DELETE` | `/api/v1/quizzes/:id/assignments/:assignmentId` | Teacher | Revoke access (`409` if attempt already started) |

## Student Access & Quiz Execution

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/student/quizzes/:accessCode` | Public | Minimal quiz metadata (`404` if draft/deleted; no questions) |
| `POST` | `/api/v1/student/quizzes/:accessCode/access` | Public (throttled) | Validate assignment/window/attempts; issue `qm_student` session cookie |
| `GET` | `/api/v1/student/quizzes/:accessCode/session` | Student Session | Quiz instructions, attempt eligibility, and past attempt list |
| `POST` | `/api/v1/student/quizzes/:accessCode/attempts` | Student Session | Atomically start new attempt or resume `IN_PROGRESS` attempt |
| `GET` | `/api/v1/student/quizzes/:accessCode/attempts/:attemptId` | Student Session | Fetch questions (stripped of `answerKey`), saved answers, `serverNow`, `deadlineAt` |
| `POST` | `/api/v1/student/quizzes/:accessCode/attempts/:attemptId/answers` | Student Session | Idempotent bulk answer save guarded by `clientSeq` and `deadlineAt + 5s` |
| `POST` | `/api/v1/student/quizzes/:accessCode/attempts/:attemptId/submit` | Student Session | Idempotent submission and transactional grading |
| `GET` | `/api/v1/student/quizzes/:accessCode/attempts/:attemptId/result` | Student Session | Visibility-gated score summary and optional post-window breakdown |

## Teacher Analytics & Reports

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/dashboard` | Teacher | Dashboard KPIs, recent/upcoming quizzes, activity, quiz & group performance |
| `GET` | `/api/v1/quizzes/:id/analytics` | Teacher | Quiz-level aggregate stats & score distribution |
| `GET` | `/api/v1/quizzes/:id/analytics/questions` | Teacher | Per-question accuracy and option selection breakdown |
| `GET` | `/api/v1/quizzes/:id/reports` | Teacher | Search, filter, sort, and paginate student performance reports |
| `GET` | `/api/v1/quizzes/:id/reports/export` | Teacher | Download 3-sheet Excel performance report (`.xlsx`) |
| `GET` | `/api/v1/quizzes/:id/attempts/:attemptId` | Teacher | Full individual student attempt inspection |
