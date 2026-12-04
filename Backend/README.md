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
- Admin APIs and screens for officer/contractor account creation, package/category routing, adding/deleting holidays, and development test clock.
- Contractor and officer sign-in requires the company name linked to the account; admin sign-in does not.
- Dashboard ageing, breach-rate, and working-day resolution metrics.
- Configurable initial-admin bootstrap and working-day/escalation unit tests.

## One-command Docker setup

From the project root:

```powershell
docker compose up --build
```

The backend waits for PostgreSQL, applies checked-in migrations, seeds a development-only administrator, then starts the API. By default in development, sign in with `admin@example.com` / `DemoAdmin@123`. The seed creates no sample grievances, officers, contractors, companies, packages, or routing rules, and never deletes existing database records. Override the demo administrator by setting both `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD`. Never use the public demo credentials in production. Open the frontend at `http://localhost:8080`; the API health endpoint is `http://localhost:5000/health`. PostgreSQL and uploaded files use persistent Docker volumes. `docker compose down -v` deletes both volumes and their data.

## Manual setup

Requirements: Node.js 20+, PostgreSQL.

```bash
npm install
cp .env.example .env
# Set DATABASE_URL, DIRECT_URL, and JWT_SECRET in .env.
# Set INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD to bootstrap the first admin.
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run dev
```

API health: `GET http://localhost:5000/health`

## Initial administrator and sign-in

Development demo credentials are `admin@example.com` / `DemoAdmin@123`; they are public and must never be used in production. To use a private admin account instead, set `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, and optionally `INITIAL_ADMIN_NAME` in the project-root `.env` for Docker Compose, or in `Backend/.env` before running `npm run db:seed` for manual setup. The password must be 8–72 bytes. The seed script only creates or updates the configured admin; it does not delete existing records.

Admins create officer and contractor accounts with a company link. Both roles must enter that linked company name at sign-in; admins do not need a company name.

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
- `GET /api/admin/holidays`
- `POST /api/admin/holidays`
- `DELETE /api/admin/holidays/:id` (administrator-only holiday deletion)
- `POST /api/admin/packages`
- `POST /api/admin/routing`
- `GET /api/admin/routing`
- `GET /api/admin/officers`
- `GET /api/admin/grievances/export` (administrator-only Excel workbook)
- `POST /api/admin/test-clock` (development only)
- `POST /api/internal/escalations/run` (requires `x-cron-secret`)

## GitHub Actions escalation schedule

Add repository secrets:
- `BACKEND_URL`: deployed backend base URL, without trailing slash.
- `CRON_SECRET`: same value as backend `CRON_SECRET`.

The backend worker polls every 30 seconds and runs once at startup, so overdue records are recovered after restarts without a user opening the app. The workflow also calls the idempotent endpoint every five minutes. Conditional database updates prevent concurrent workers from escalating a grievance twice.

## Important implementation notes

This is a runnable starter, not a fully production-certified implementation. Before submission/deployment:
1. Attachments and acknowledgement PDFs are stored on the backend filesystem under `LOCAL_STORAGE_DIR` (defaults to `uploads/`). Docker Compose mounts this directory as a persistent volume. Existing Supabase-backed records remain readable when the legacy Supabase credentials are configured.
2. The working-day helper uses the `Asia/Kolkata` calendar independently of the Node process timezone; timestamps are stored as UTC instants.
3. Contractor reopen-window validation (10 calendar days) and automatic closure after 10 working days are included.
4. Review all state transitions and authorization policies before production. Internal notes, audit entries, and restricted attachments are never returned in contractor responses; never add an export that bypasses these filters.
5. Apply the `closure_satisfaction_rating` migration before deploying the updated backend. Contractors must select a 1–5 rating to close a resolved grievance; automatic system closure does not assign a rating.
6. Transactions that update grievance state write their audit and notification records atomically. SLA holidays are loaded before opening these transactions, and notification-producing transactions use a 15-second timeout to accommodate hosted database latency.

## Test

```bash
npm test
```
