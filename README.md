# QuizMaster — Enterprise Quiz Management Platform

An enterprise-grade assessment platform built with **Next.js 16**, **NestJS 11**, **MongoDB + Mongoose**, and **ExcelJS**.

## Features

- **Excel-Driven Quiz Generation:** 7-step wizard (`Upload -> Analyze -> Validate -> Preview -> Configure -> Assign -> Publish`) supporting multi-sheet scanning, OpenXML normalization, duplicate hashing, downloadable error reports (`.xlsx`), and original file preservation.
- **Batch Group Management:** Create cohorts (e.g., `MERN_BATCH_01`) with whitespace-only bulk email parsing (spaces, tabs, newlines), live validation preview, multi-group membership, and soft-delete protection.
- **Snapshot-Safe Assignments:** Assign quizzes to existing groups, direct emails, or both simultaneously without duplicating assignments; preserves historical membership snapshots; supports pre-attempt revocation.
- **Distraction-Free Student Exam Engine:** Email-based backend authorization, server-authoritative countdown timer, 5-state question navigator palette, keyboard shortcuts (`1–4` / `A–D` / `←` `→`), debounced + offline `localStorage` autosave with `clientSeq` conflict protection, and automatic expiration submission.
- **Analytics & Excel Export:** Dashboard KPIs, score distribution charts, question-wise accuracy analysis, filtered/sorted student reports, and 3-sheet `.xlsx` exports.

## Prerequisites

- **Node.js** `v22+` / `v24+` (verified on `v24.12.0`)
- **npm** `v10+` (on Windows PowerShell, invoke `npm.cmd` and `npx.cmd` if execution policy blocks `.ps1`)
- **MongoDB** replica set URI (Atlas or local replica set for multi-document transactions)

## Environment Setup

Copy the example environment file and configure your secrets:

```bash
cp apps/api/.env.example apps/api/.env
```

Required variables in `apps/api/.env`:
- `MONGODB_URI` — MongoDB connection string (never commit `.env` to Git)
- `MONGODB_DB_NAME` — Database name (default: `quizmaster`)
- `JWT_SECRET` — Random secret string (`>= 32` characters)
- `APP_ORIGIN` — Allowed origin(s) for mutation `Origin` checks (default: `http://localhost:3000`)

## Installation, Seed & Running

```bash
# 1. Install dependencies across workspaces
npm.cmd install

# 2. Verify MongoDB connectivity
npm.cmd --workspace=apps/api run db:check

# 3. Seed the demo teacher account
npm.cmd run seed

# 4. Start API (port 4000) and Web (port 3000) concurrently
npm.cmd run dev
```

*(Note: If port `3000` is occupied on your machine, start web on another port such as `npx.cmd next start -p 3005` and include that origin in `APP_ORIGIN`.)*

## Demo Credentials

- **Teacher Login URL:** `http://localhost:3000/login`
- **Email:** `teacher@quizmaster.local`
- **Password:** `QuizMaster@2026`

## Testing & Verification Commands

```bash
# Run API unit tests (Excel parser, email parser, grading)
npm.cmd --workspace=apps/api test

# Run API E2E integration & security tests
npm.cmd --workspace=apps/api run test:e2e

# Run frontend lint & production builds for both apps
npm.cmd run lint
npm.cmd run build
```

## Documentation

- [System Architecture & Collections](./docs/02-architecture.md)
- [REST API Reference](./docs/API.md)
- [Phase 1 Analysis (Superseded Stack Notes)](./docs/01-phase1-analysis.md)
- [Implementation Progress Log](./docs/PROGRESS.md)
- [Final Implementation & Verification Report](./docs/FINAL_REPORT.md)
