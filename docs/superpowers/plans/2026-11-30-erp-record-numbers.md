# ERP Record Numbers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give customers, partners, and projects stable, searchable internal-facing numbers.

**Architecture:** Three access-restricted PostgreSQL number tables use independent sequences. A trigger allocates new numbers without changing legacy data or permissions. The app formats and searches the numbers only in existing permission-filtered views.

**Tech Stack:** PostgreSQL 17, Prisma 7, Next.js App Router, Vitest.

**Spec:** Approved ERP record-number design (2026-11-30, customer C, partner PT, project PJ).

## Global Constraints

- Do not publish this worktree or apply its migration to production without separate approval.
- Do not change IDs, URLs, authorization, financial records, or existing integrations.
- Keep numbering out of forms. Do not reuse deleted numbers.
- Display and search only on internal lists/project details; keep existing external project DTO unchanged.
- Do not attach numbers directly to publicly granted source tables. New mapping tables have RLS, and public-facing database roles get no grants on them, their sequences, or the trigger function.

## Review Focus

- Same creation time on legacy rows: ID is the deterministic tie-breaker.
- Concurrent registration: each table has a database-owned sequence and a unique indexed number.
- Wrong prefix, malformed value, or overflow: no numeric match; original text search still works.
- A presentation number must not truncate at 10,000 or affect URL links.
- Existing database rows' update timestamps must be unaffected by backfill.

## Task 1: Format and validate search

**Files:** src/lib/recordNumber.ts, src/__tests__/recordNumber.test.ts.

- [ ] First verify that `formatRecordNumber("partner", 10000)` renders PT-10000, that the right prefix accepts a pasted number regardless of case, and that wrong-prefix, zero, and overflowing input do not match.
- [ ] Implement `formatRecordNumber` and `parseRecordNumber` with a type-specific prefix, a minimum width of four digits, and a 32-bit positive upper bound for search.

## Task 2: Persist and verify

**Files:** prisma/schema.prisma, prisma/migrations/20261130130000_erp_record_numbers/migration.sql.

- [ ] Prove applied schema state independently on a disposable database: legacy rows including timestamp ties have fixed numbers, new inserts without supplying numbers get unique values, delete/recreate does not reuse.
- [ ] Backfill each mapping by `createdAt, id`; use positive and unique constraints and database-owned identity numbers. Source INSERT triggers run in the same transaction, and migration locks block writes (not reads) during backfill.
- [ ] Verify that existing internal IDs, `updatedAt` and link foreign keys survive the migration unchanged.

## Task 3: Wire the approved surfaces

**Files:** customer and partner list components, projects workspace/list query, project detail, shared RecordNumber component.

- [ ] Wire search to existing forms and filters, and show a quiet readable number beside the name. Do not expand visibility or add a menu.
- [ ] Check project links, desktop/mobile behavior and full tests, lint, type-check and build. Report the separate branch for approval.
