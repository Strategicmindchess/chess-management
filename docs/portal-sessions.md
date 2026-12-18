# Demo and one-off session management

## Setup

The additive migration is in `prisma/migrations/20261218180000_portal_sessions/migration.sql`. Use the project's migration workflow on databases with a consistent migration history. On an existing database provisioned outside Prisma Migrate, verify the schema and baseline first. Do not replay the old initial migrations over existing tables. The local development database received this SQL directly in a transaction. It has no migration ledger.

Run `npm run db:generate` and restart the app after the schema change. The optional server variable `DEMO_CONVERTED_FEE` defaults to 400 whole rupees. It is read when recalculating a demo, with no automatic backfill. Empty values fall back to 400. Microsoft Teams meeting links are disabled unless MICROSOFT_TEAMS_ENABLED is explicitly true.

## Using the screens

- In Admin → Coaches & Students → New account, choose Sales Coordinator. This grants demo review and follow-up at `/coordinator`. Scheduling, fees and special-session creation remain admin-only.
- In Admin → Demo Management, enter the coach's account email and either a student account email or a lead name and contact. Leads have no portal access. Student accounts see their own scheduled demos in My Demos.
- Coaches can submit attendance and at least 50 words of feedback from My Demos. They can revise feedback in History until a final conversion decision. Returning to pending keeps the lock. Admin can correct the log. Attendance opens at the scheduled start for both roles. A final decision requires a submitted, held demo. Marking a demo as not held excludes it from conducted totals and payout.
- The dashboard uses IST calendar dates and Monday-start weeks. Unconnected counts submitted demos excluding Connected and Demo Not Held. Counts cover the date and coach filters across all session views.
- For Cover-up & Masterclass, enter the coach's per-session rate and up to 100 enrolled account emails. A completed session earns that rate once regardless of absences. Correct attendance in History. Existing recurring records and booking requests remain separate.
- Admin → Payouts → By Coach and Teacher → My Payouts include payable one-off sessions by scheduled month. By Batch remains limited to regular records. The session ID uniquely identifies the stored payout. Version checks prevent concurrent edits from overwriting one another.

## Verification

Run `npm test -- tests/portal-sessions.test.ts`. To include the local PostgreSQL integration test, set `$env:SMC_LOCAL_SESSION_TEST='1'` in PowerShell before running the command. The test accepts a localhost database only and rolls back its fixtures. It exercises regular batch creation and listing, five demos, both special types, feedback enforcement, payout corrections and dashboard counts.
