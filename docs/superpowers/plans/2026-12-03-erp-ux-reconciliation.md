# ERP UX Reconciliation Implementation Plan

**Goal:** Separate urgent vs incomplete work, explain empty CRM filters, and make existing settlement visible before transaction history.

**Architecture:** Reuse the existing scoped project/CRM rules for both Today surfaces. Keep filter changes inside the CRM client and reorder the existing settlement markup.

**Tech stack:** Next.js App Router, React, Prisma, Vitest, local PostgreSQL and Playwright.

**Spec:** 2026-12-03 independent review and the user's approval of three items.

- [x] First reproduce the three failures in a local signed-in browser fixture. Cover a missing scope, an imminent unassigned task, one CRM plan, and a project with 6 due tasks. Verify the exact same direct dashboard link and at most five preview rows.
- [x] Add a minimal dashboard read and share scoped backfill interpretation with `ProjectWorkspace`. Show `오늘 처리` and nonzero `보완 필요` independently; do not promote backfill into the first five. Project and CRM access must still gate reads.
- [x] Show selected filter/owner and matching criteria in CRM empty results. Verify that additional filter removal does not drop the selected category; switching to `전체 담당` must be explicit. Keep eligibility and saves unchanged.
- [x] Move unchanged settlement metrics and the collapsed classification entry before the amount list. Verify order and known fixture cash/missing-date result on desktop and 390 CSS px. Retain the external-role gate.
- [x] Run repo checks, the design detector, and the desktop/mobile browser fixture. No migrations, environment or integration changes.
- [ ] Obtain explicit production approval before any push or deploy.

## Verification, 2026-12-03 KST

- `npm test`: 923 passed, 85 opt-in tests skipped. Includes separate zero-due and backfill-only preview regression. `npx tsc --noEmit`, lint (one existing DOT warning), and production build succeeded.
- Signed-in browser fixture on a local PostgreSQL DB: dashboard count and five-row cap plus Today link, CRM empty criteria and preserving the category when clearing filters, and settlement order and unchanged cash total passed at 1420 and 390 CSS px. Captures contain synthetic data only.
- Diff review: dashboard reads remain under existing permissions; no finance formulas, event qualification, migration, authentication, or integration scheduling changes. Render still tracks the existing production revision until approved.

## DOT follow-up · two approved refinements

- Use the existing Today scope and CRM planning result to count missing scopes, unassigned tasks, and missing quote follow-up dates separately. Derive the visible total from the same counts, omit zero reasons, and render the same reason text next to the total on both entry points.
- Rename only the mobile CRM category disclosure to `연락 분류 더 보기`; retain the advanced filter, choices, state and desktop layout.
- Check a single-reason and a mixed-reason case; compare dashboard and Today, then open and select a contact category at 390 CSS px. No push or deploy before separate approval.
