# ERP Sales and Spending Implementation Plan

> **For agentic workers:** Execute and verify the four tasks in order, then release only the reviewed work.

**Goal:** Show actionable follow-ups in CRM and project work and let users trace spending by classification, date and project.

**Architecture:** Keep the existing route and role boundaries. Derive attention from recorded CRM activities and spend reports from canonical ledger and payment rows. Schema changes are additive only.

**Tech Stack:** Next.js, React, Prisma, PostgreSQL, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-erp-sales-and-spending-design.md`

## Global Constraints

Keep the two-user inquiry rule, do not touch mail or VenueDA, never convert missing dates into real dates, and preserve existing project/accounting balances.

## Review Focus

- No alert before a known latest quote ages 3 Korean calendar days; no re-alert after logged receipt.
- Past or future follow-up entries are not duplicated by quote alerts; terminal stages never show up.
- No invisible project name, number, link or search match is returned.
- Korea month/year rollover cannot depend on the runtime time zone.
- Two payments in different months are distinct cash entries, not two copies of the purchase amount. Unknown use/payment dates do not enter a date-based sum.

## Tasks

### 1. Follow-up
- [ ] Add failing policy tests for unscheduled new leads and quote age / response / prioritization. Extend `crmPolicy.ts`, CRM select and change action, migration and both Today consumers.
- [ ] Verify an outbound reply cannot suppress a missing-customer-reply alert. Check assignment and permissions.

### 2. CRM detail
- [ ] Add tests for normalized phone and text search; show a permission-scoped project code/name and a paged, on-demand activity list in the existing detail action.
- [ ] Verify no access is expanded and filter/search selection composes predictably.

### 3. Customer and dates
- [ ] Add tests for KST year/month rollover and sort/paging/filter parsing. Wire the same query to the table and XLSX export, server-authenticated and limited to intended customer columns.
- [ ] Verify the export, filter persistence, and dashboard display times.

### 4. Finance and release
- [ ] Add tests for classifications, paid vs planned totals, and unknown use/payment dates. Add nullable class/use date for purchases, validated edit action, and class/date-basis control with drilldown.
- [ ] Verify no legacy date/classification is created, and unknown operating dates remain outside explicit use-date and payment-date period sums. Show authorized outstanding settlement alerts.
- [ ] Apply migrations to a test database, run type/lint/tests/build, take and verify production backup, push only named changes, and verify the new Render deploy and production views.
