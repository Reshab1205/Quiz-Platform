# Phase 1: Repository, Environment, and Excel Analysis

> **Superseded Note (2026-12-03):** Following Phase 1, the project owner updated the core stack decisions: **MongoDB + Mongoose** replaced PostgreSQL, Prisma, and `pg-boss`, and **email-based quiz assignment authorization without OTP/SMTP** replaced email OTP verification. See [`02-architecture.md`](./02-architecture.md) and [`FINAL_REPORT.md`](./FINAL_REPORT.md) for the implemented architecture.

**Date:** 2026-12-03  
**Project Root:** `C:\Users\Reshab\.gemini\antigravity\scratch\quiz-platform`

---

## 1. Repository Analysis

- **Status:** Greenfield project. No existing application source code, package manifests, database migrations, or UI components were present prior to initialization.
- **Initialization:** Created the project directory with Git initialized (`git init`), baseline `.gitignore`, `README.md`, and stored a copy of the reference Excel workbook at `docs/reference/CSE_SET_1_150Q_Networking_APIs_OS.xlsx`.
- **Implementation Constraint:** Per project instructions, an architecture proposal (`docs/02-architecture.md`) is presented for approval before scaffolding application workspaces, installing dependencies, or creating databases.

---

## 2. Environment Constraints

| Component | Status / Version | Operational Notes & Constraints |
|---|---|---|
| **Operating System** | Windows (PowerShell) | Execution policy blocks `npm.ps1`; **always invoke `npm.cmd` and `npx.cmd`**. |
| **Node.js** | `v24.12.0` | LTS/Current runtime available on `PATH`. |
| **npm** | `11.8.0` | Use via `npm.cmd`. Supports npm workspaces. |
| **Git** | `2.52.0.windows.1` | Available on `PATH`. |
| **PostgreSQL** | `16` (`postgresql-x64-16` service running) | Binary at `C:\Program Files\PostgreSQL\16\bin\psql.exe` (not on `PATH`). **Database credentials are currently unknown.** |
| **Python** | Not installed | Do not rely on Python scripts or node-gyp native builds requiring Python. |
| **Docker** | Not installed | Local services cannot be containerized with Docker Compose during local dev. |
| **Redis** | Not installed | Must not require Redis locally; use PostgreSQL-backed job queues (`pg-boss`) and DB-backed counters/sessions. |
| **npm Package Versions** | Verified via registry | `next`: `16.5.0`, `@nestjs/core`: `12.6.3`, `exceljs`: `4.4.0`. Note: `prisma` `latest` tag points to `8.0.0-rc.36`; **pin to a stable major release** during implementation. |

---

## 3. Attached Excel File Analysis (Source of Truth)

**Reference File:** `CSE_SET_1_150Q_Networking_APIs_OS.xlsx` (`36,798` bytes)  
**Verified Copy:** `docs/reference/CSE_SET_1_150Q_Networking_APIs_OS.xlsx`

### 3.1 Workbook & Storage Structure

| Property | Observed Value | Parser Implication |
|---|---|---|
| **Worksheet Count** | `1` (`Questions`) | Reference has 1 sheet, though multi-sheet scanning is mandatory for general uploads. |
| **Excel Table** | `CSE150Set1Questions` (`A1:N151`) | Frozen header row at Row `1`; `150` data rows (`2..151`). |
| **XML Cell Encoding** | `1,664` inline strings (`t="str"`), `450` numeric (`t="n"`), empty `xl/sharedStrings.xml` | Custom/lightweight XML parsers that only read `sharedStrings.xml` will fail. **`exceljs` handles both inline and shared strings reliably.** |
| **Merged Cells** | None | Standard tabular layout (`sheetViews`, `cols`, `sheetData`, `pageMargins`, `tableParts`). |

### 3.2 Column Schema (14 Columns in Order)

| Col | Header Name | Observed Data Type | Sample / Observed Values |
|---|---|---|---|
| `A` | `Title` | String | `"Application Load Balancer"` (short descriptive label) |
| `B` | `Level of Difficulty` | String (Enum) | `Easy`, `Medium`, `Hard` |
| `C` | `Score` | Number | `1`, `2` |
| `D` | `Negative Score` | Number | `0` |
| `E` | `Question Description` | String | Full question stem |
| `F` | `Answer Choice 1` | String | Option 1 text |
| `G` | `Answer Choice 2` | String | Option 2 text |
| `H` | `Answer Choice 3` | String | Option 3 text |
| `I` | `Answer Choice 4` | String | Option 4 text |
| `J` | `Correct Answer Choice` | Number (1-based index) | `1`, `2`, `3`, `4` |
| `K` | `Tags` | Semicolon-delimited String | `"Load Balancing; Application Load Balancer; L7"` |
| `L` | `Course Outcomes (COs)` | String | `CO2`, `CO3`, `CO4` |
| `M` | `Bloom's Taxonomy` | String | `Remember`, `Understand`, `Apply`, `Analyze` |
| `N` | `Topic` | String (`Category - Subtopic`) | `"Load Balancing - Application Load Balancer"` |

### 3.3 Data Profile & Distributions (150 Questions)

| Dimension | Breakdown |
|---|---|
| **Question Types** | `150` single-correct MCQs (`MCQ_SINGLE`), each with 4 options |
| **Total Marks** | `200` (`100` questions × `1` mark + `50` questions × `2` marks) |
| **Negative Score** | `0` across all `150` rows |
| **Difficulty** | `Easy`: `68`, `Medium`: `54`, `Hard`: `28` |
| **Correct Answer Index** | `1`: `27`, `2`: `37`, `3`: `43`, `4`: `43` |
| **Course Outcomes (COs)** | `CO3`: `119`, `CO4`: `29`, `CO2`: `2` |
| **Bloom's Taxonomy** | `Understand`: `72`, `Apply`: `44`, `Analyze`: `27`, `Remember`: `7` |
| **Topic Prefixes (10 Categories)** | `Low Level Design`: `29`, `APIs`: `24`, `Networking Essentials`: `23`, `Security`: `22`, `DevOps`: `18`, `Load Balancing`: `16`, `Client Server Design Architecture`: `11`, `Frameworks and Tools`: `5`, `Caching`: `1`, `System Design Concepts`: `1` |

### 3.4 Data Quality Findings

- **Empty cells:** `0` empty cells across all 150 rows × 14 columns.
- **Duplicate Question Descriptions:** `0`.
- **Duplicate Titles:** `3` duplicated `Title` values exist with distinct `Question Description` and options. Therefore, **`Title` is strictly a display label and must never be used as a uniqueness key**.

---

## 4. Excel Import Mapping, Validation & Traceability Rules

### 4.1 Column Matching Rules

- Columns are matched **by header name, not column position**:
  - Normalize header strings by trimming leading/trailing whitespace, collapsing internal whitespace to a single space, and comparing case-insensitively.
- **Mandatory Columns:**
  - `Question Description`
  - `Answer Choice 1`
  - `Answer Choice 2`
  - `Correct Answer Choice`
  - `Score`
- **Optional Columns:**
  - `Title`
  - `Level of Difficulty` (`Easy` | `Medium` | `Hard`)
  - `Negative Score` (defaults to `0` when absent or empty)
  - `Answer Choice 3..N` (detected dynamically by matching `Answer Choice <k>` headers)
  - `Tags` (split on `;`, trimmed, empty tokens removed)
  - `Course Outcomes (COs)` (soft warning if value does not match `/^CO\d+$/i`)
  - `Bloom's Taxonomy` (soft warning if not one of the 6 standard levels: `Remember`, `Understand`, `Apply`, `Analyze`, `Evaluate`, `Create`)
  - `Topic`
  - `Question Type` (optional explicit override column; if absent, type is inferred)

### 4.2 Question Type Inference

- Single positive integer in `Correct Answer Choice` (e.g., `1`..`N`) → **`MCQ_SINGLE`** (the only type present in the attached file).
- Comma-separated list of integers (e.g., `1,3`) → **`MCQ_MULTIPLE`** (supported as a clean extension point via `QuestionTypeHandler` registry).
- If the optional `Question Type` column is provided, its explicit value overrides inference and is validated against registered question type handlers.

### 4.3 Row-Level Validation Rules

1. `Question Description` is non-empty after trimming.
2. `Score` is numeric and `> 0`.
3. `Negative Score` (if provided) is numeric and `0 <= Negative Score <= Score`.
4. At least `2` non-empty answer choices (`Answer Choice 1`, `Answer Choice 2`) and **no gaps** between populated answer choice indices (e.g., Choice 3 empty while Choice 4 is populated is invalid).
5. Populated answer choices are **distinct** within the same question (case-insensitive trimmed comparison).
6. `Correct Answer Choice` parses cleanly to valid 1-based index(es) pointing to **non-empty** option(s).
7. `Level of Difficulty`, when present, belongs to `{Easy, Medium, Hard}` (case-insensitive normalized).

### 4.4 Duplicate Detection

- **Canonical Content Hash:** `SHA-256` over `normalize(Question Description) + "|" + sorted(normalize(option_1..option_k)).join("|")`, where `normalize()` trims, collapses whitespace, and lowercases.
- **Intra-file or Same-Quiz Duplicate:** Marked with status `DUPLICATE`, **not imported**, and reported clearly in the validation summary and downloadable error report.
- **Cross-Quiz Duplicate (same teacher, different quiz):** Allowed to import, surfaced as an **import warning** so the teacher knows the question already exists in another quiz.

### 4.5 Multi-Sheet, Blank Rows & File Limits

- **Multi-sheet Handling:** Every worksheet in the workbook is scanned. Any worksheet lacking the mandatory headers is **never silently skipped** — a structured warning is emitted in the import report specifying the sheet name and missing columns.
- **Blank Rows:** Completely empty rows are counted and reported in the import summary rather than failing validation or being silently ignored.
- **File Security & Limits:**
  - Accepted format: `.xlsx` only, verified by **both** file extension and ZIP magic bytes (`PK\x03\x04`).
  - Maximum file size: `10 MB` (configurable via env).
  - Maximum rows per workbook: `5,000` (configurable via env).

### 4.6 Zero-Silent-Discard & Traceability Guarantee

- The uploaded original `.xlsx` file is stored on disk/object storage with its `SHA-256` checksum and metadata (`ExcelImport` record).
- **Every parsed row** (`VALID`, `INVALID`, `DUPLICATE`) is persisted in `ExcelImportRow` with its sheet name, row number, raw payload, normalized payload, validation errors, and warnings.
- Teachers can download a **Validation / Error Report (`.xlsx`)** containing all original columns plus `Status` and `Errors` columns.

---

## 5. Documented Assumptions & Ambiguities

Where specifications were open to interpretation, the safest enterprise choice has been selected:

1. **Teacher Onboarding:** A CLI seed script creates the initial teacher account. Public self-registration is disabled by default and gated behind `ALLOW_TEACHER_SIGNUP=false`.
2. **Pass Mark:** Not defined in the Excel template or prompt; added as a configurable per-quiz `passPercentage` field defaulting to `40%`.
3. **Result Visibility:** Modeled with enum `IMMEDIATE | AFTER_QUIZ_ENDS | MANUAL_RELEASE | HIDDEN` alongside an explicit `showCorrectAnswers` boolean flag.
4. **Negative Marking:** Per-question `Negative Score` from Excel is preserved as the source of truth; a quiz-level `negativeMarkingEnabled` toggle controls whether negative deductions are applied during grading.
5. **Total Marks:** Computed dynamically from the sum of imported question `Score` values and exposed as read-only on the quiz.
6. **Quiz Status Lifecycle:** Stored status is `DRAFT | PUBLISHED | ARCHIVED`. Operational states (`Scheduled`, `Active`, `Completed`) are derived dynamically from `status` + UTC `[startAt, endAt]` window.
7. **Multiple Attempts Analytics:** All attempts are retained; quiz-level and student-level summary analytics aggregate each student's **best submitted attempt**, while attempt history lists every attempt.
8. **Question Title Uniqueness:** `Title` is non-unique (confirmed by 3 duplicate titles in the reference workbook) and treated purely as a label.
9. **Student Accounts:** Passwordless. Students authenticate per quiz via email OTP; student identity is keyed by normalized lowercase email (optional display name).
10. **Group Assignment Semantics:** Snapshot semantics at assignment time — all current group members receive `QuizAssignment` rows when assigned. Subsequent group edits do not silently grant/revoke access; an explicit **"Sync new members"** action allows teachers to add newly joined group members without affecting existing assignments or attempts.
11. **Access Revocation:** A teacher may revoke a student's quiz assignment **only if no attempt has started** (`HTTP 409 Conflict` otherwise) to protect audit and attempt integrity.
12. **Post-Publish Immutability:** Once a quiz is `PUBLISHED`, its questions and marks lock to prevent unfair mid-flight grading drift. Schedule windows, result visibility, and student/group assignments remain editable.
13. **Timezones:** All timestamps are persisted in UTC (`timestamptz`) and formatted in the viewer's timezone; teachers also have a configurable profile timezone.
14. **Timer Enforcement:** Authoritative deadline is server-computed on attempt start: `deadlineAt = min(startedAt + durationMinutes, quiz.endAt)`. The timer does not pause on disconnect or refresh.
15. **Email Enumeration Tradeoff:** Because the UX requires meaningful eligibility errors to students, eligibility feedback is returned while enforcing strict rate limiting (per-IP and per-email+quiz) and returning a generic message when a quiz does not exist or is unpublished.
16. **Explicitly Deferred / Future Extensions:** Question/option shuffling, browser proctoring (tab-switch/fullscreen telemetry), and a cross-quiz shared question bank are out of scope for v1, though the schema leaves clean extension seams.
17. **Accessibility Standard:** Target **WCAG 2.1 Level AA** compliance (keyboard navigation, ARIA roles, contrast ratios, focus management).

---

## 6. Missing Inputs Required Before Implementation

1. **PostgreSQL Credentials / Permissions:**
   - Need connection credentials (`host`, `port`, `user`, `password`) for the running local `postgresql-x64-16` service, or permission to create databases `quiz_platform` and `quiz_platform_test`.
2. **SMTP Provider Details:**
   - Need SMTP configuration (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) for live OTP delivery, or confirmation to use the built-in development `file`/`log` mail transport for local development & automated testing (note: the `file`/`log` transport will intentionally refuse to boot when `NODE_ENV=production`).
