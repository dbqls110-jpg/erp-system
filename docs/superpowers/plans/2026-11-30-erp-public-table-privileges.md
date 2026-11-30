# ERP Public Table Privileges Implementation Plan

> **For agentic workers:** Use the repository's test-first database integration checks. No cloud configuration or mail changes are part of the migration.

**Goal:** Remove public API-role grants on existing customers, partners, and projects while keeping application and trusted service access.

**Architecture:** One PostgreSQL transaction enables ordinary RLS without FORCE or policies, and revokes only PUBLIC, anon, and authenticated privileges on the three tables. Explicit checks fail closed if the app owner or role invariants do not match.

**Tech Stack:** PostgreSQL 17, Prisma migrations, Vitest, Render.

## Constraints and review focus

- Do not alter client-facing projects, mailbox settings, VenueDA keys, Data API, tables other than the three named, or trusted service grants.
- Existing tables have no policies or column ACLs in production. Check for inherited or column-level privileges after revocation.
- Limit migration lock waits; backup and test restore before pushing the isolated change.

## Tasks

1. Reproduce the exposed role grants safely using an isolated PostgreSQL fixture; add assertions for public-role denial, enabled RLS, and preserved PostgreSQL owner access.
2. Apply the migration to the fixture, rerun the real DB and regression tests, and verify old relationships and numbering remain unaffected.
3. Back up and test restore the live ERP schema, run the exact approved migration via Render, verify permissions and internal UI, and check the actual scheduler and a consented VenueDA test conversation.
