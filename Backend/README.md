# Contractor Grievance Redressal Backend

Express + PostgreSQL + Prisma starter backend for Assignment 2.

## Included

- JWT login and role-based access middleware.
- Contractor grievance creation and company-level visibility checks.
- PDF acknowledgement letters containing the registered grievance number.
- Contractor satisfaction ratings when a resolved grievance is closed by the contractor.
- Administrator-only Excel export of the complete grievance register.
- Package/category routing snapshot saved on each grievance.
- IST working-day calendar (Sunday, 2nd/4th Saturday, DB holidays).
- Level 1 acknowledgement (2 working days) and resolution (7 working days) deadlines; Level 2/3 resolution (5 working days each).
- Pausable SLA clocks and original/current deadline tracking.
- Restart-safe escalation worker (30-second polling) plus an idempotent cron endpoint.
- Private officer notes and attachments with authorization on upload and download.
- In-app/email notification outbox records and audit trail.
- Admin APIs and screens for officer/contractor account creation, package/category routing, holidays, and development test clock.
- Dashboard ageing, breach-rate, and working-day resolution metrics.
- Demo seed users and working-day/escalation unit tests.

## Setup

Requirements: Node.js 20+, PostgreSQL.

```bash
npm install
cp .env.example .env
# Update DATABASE_URL and JWT_SECRET in .env
npx prisma generate
npx prisma migrate dev --name init
npm run db:seed
npm run dev
```

API health: `GET http://localhost:5000/health`

## Demo users

All demo users use password `Password@123`:

- contractor@example.com
- l1@example.com
- l2@example.com
- l3@example.com
- admin@example.com

Do not use these credentials outside local development.

## Main API routes

- `POST /api/auth/login`
- `POST /api/grievances` (contractor)
- `GET /api/grievances`
- `POST /api/grievances/duplicates`
- `GET /api/grievances/:id`
- `GET /api/grievances/:id/acknowledgement` (authorized PDF download)
- `PATCH /api/grievances/:id/status`
- `POST /api/grievances/:id/notes` (officer/admin)
- `POST /api/grievances/:id/attachments` (officer/admin; private)
- `GET /api/grievances/attachments/:id` (authorized download)
- `POST /api/grievances/:id/pause` (officer/admin)
- `POST /api/grievances/:id/resume` (contractor)
- `GET /api/notifications`
- `GET /api/dashboard`
- `GET /api/admin/companies`
- `POST /api/admin/users` (administrator creates an officer or contractor login)
- `POST /api/admin/packages`
- `POST /api/admin/routing`
- `GET /api/admin/routing`
- `GET /api/admin/officers`
- `GET /api/admin/grievances/export` (administrator-only Excel workbook)
- `POST /api/admin/holidays`
- `POST /api/admin/test-clock` (development only)
- `POST /api/internal/escalations/run` (requires `x-cron-secret`)

## GitHub Actions escalation schedule

Add repository secrets:
- `BACKEND_URL`: deployed backend base URL, without trailing slash.
- `CRON_SECRET`: same value as backend `CRON_SECRET`.

The backend worker polls every 30 seconds and runs once at startup, so overdue records are recovered after restarts without a user opening the app. The workflow also calls the idempotent endpoint every five minutes. Conditional database updates prevent concurrent workers from escalating a grievance twice.

## Important implementation notes

This is a runnable starter, not a fully production-certified implementation. Before submission/deployment:
1. New attachments are stored in a private Supabase Storage bucket. Create the bucket named by `SUPABASE_STORAGE_BUCKET` (defaults to `grievance-attachments`) before uploading. Configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the backend environment; the service role key must never be exposed to the frontend. Existing attachments stored on disk remain downloadable from their original local paths.
2. The working-day helper uses the `Asia/Kolkata` calendar independently of the Node process timezone; timestamps are stored as UTC instants.
3. Contractor reopen-window validation (10 calendar days) and automatic closure after 10 working days are included.
4. Review all state transitions and authorization policies before production. Internal notes, audit entries, and restricted attachments are never returned in contractor responses; never add an export that bypasses these filters.
5. Apply the `closure_satisfaction_rating` migration before deploying the updated backend. Contractors must select a 1–5 rating to close a resolved grievance; automatic system closure does not assign a rating.
6. Transactions that update grievance state write their audit and notification records atomically. SLA holidays are loaded before opening these transactions, and notification-producing transactions use a 15-second timeout to accommodate hosted database latency.

### Supabase Storage

Create a **private** bucket in the Supabase Dashboard (default name: `grievance-attachments`). Configure the backend environment with the project URL, server-only service role key, and optionally `SUPABASE_STORAGE_BUCKET` if using a different bucket name. The backend uploads files to the bucket and proxies downloads only after the existing grievance access checks, so no public bucket or browser service key is needed. Old disk-backed attachments continue using the local download path.

Acknowledgement PDFs are generated and saved on grievance submission under the bucket prefix `acknowledgement_letter/<grievanceNumber>.pdf`. The PDF download endpoint can regenerate and save a missing letter on demand. The grievance record stores only the private object key.

## Test

```bash
npm test
```
