# Contractor Grievance Redressal Portal

ResolveDesk is a role-based portal for submitting and resolving contractor grievances. It includes a public three-section landing page, configurable package/category routing, working-day SLAs, automatic escalation, audit history, private documents, and administrator tools.

## Requirements

- Docker Desktop with Docker Compose (recommended one-command setup)
- Node.js 20 or newer
- PostgreSQL

## Start the full app with Docker

From the project root:

```powershell
docker compose up --build
```

Open `http://localhost:8080`. The API is also available at `http://localhost:5000`; its health endpoint is `http://localhost:5000/health`.

Compose starts PostgreSQL, waits for it to become healthy, then starts the backend. The backend applies checked-in Prisma migrations and seeds a development-only administrator before starting the API and escalation worker. It does not create sample grievances, officers, contractors, companies, packages, or routing rules. The frontend is served by Nginx and proxies `/api` requests to the backend.

PostgreSQL data and uploaded files are stored in separate named Docker volumes. `docker compose down` stops the services but preserves these volumes. **`docker compose down -v` permanently deletes the database and uploaded files.** Compose uses development-only database credentials and a development JWT secret; do not expose this setup publicly.

Uploads and acknowledgement PDFs are stored in the backend's local `uploads/` directory, mounted as the `grievance_uploads` volume. PostgreSQL stores their paths and metadata, not the file bytes. No Supabase credentials are needed for the local Compose setup.

## Run manually without Docker

### 1. Configure and start the backend

In PowerShell:

```powershell
cd Backend
npm install
Copy-Item .env.example .env
```

Edit `Backend/.env` and set database credentials and a strong `JWT_SECRET`. The Prisma schema uses both `DATABASE_URL` and `DIRECT_URL`; add `DIRECT_URL` to the file. For a local PostgreSQL instance, both can use the same connection string. For a hosted database, use the provider-recommended pooled URL for `DATABASE_URL` and direct connection URL for `DIRECT_URL`. Files are stored under `LOCAL_STORAGE_DIR` (defaults to `uploads/`).

Apply the checked-in migrations, seed the administrator and start the API:

```powershell
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run dev
```

The API listens on `http://localhost:5000` by default. Check `http://localhost:5000/health` for its health response. The frontend can be started in a second terminal using the steps below.

### 2. Start the frontend

Open another terminal:

```powershell
cd Frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). `VITE_API_URL` defaults to `http://localhost:5000/api`; change it in `Frontend/.env` if the API runs elsewhere, then restart Vite.

### Initial administrator and sign-in

Demo credentials for the current local development database:

| Role | Email | Company name at sign-in | Password |
|---|---|---|---|
| Contractor | `contractor@gmail.com` | `amazon` | `12345678` |
| Level 1 officer | `l1@gmail.com` | `amazon` | `12345678` |
| Level 2 officer | `l2@gmail.com` | `amazon` | `12345678` |
| Level 3 officer | `l3@gmail.com` | `amazon` | `12345678` |
| Admin | `admin@example.com` | Leave blank | `DemoAdmin@123` |

These are public development-only credentials; never use them in production or for real accounts. A fresh database seeds only the admin account; the admin must create contractor and officer accounts from Administration and link them to a company. To use a different admin for local development, set both `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` in the project-root `.env` before running Docker Compose. For manual backend setup, set them in `Backend/.env` before running `npm run db:seed`. Passwords must be 8–72 bytes.

The development seed creates only the demo administrator; it does not create sample grievances, officers, contractors, companies, packages, or routing rules, and it does not delete existing database records. After signing in, create officer and contractor accounts and link each to a new or existing company. Contractor and officer sign-in requires the linked company name; admin sign-in does not. Configure packages separately.

## Architecture

```mermaid
flowchart LR
    Contractor["Contractor"]
    Officers["L1 · L2 · L3 Officers"]
    Admin["Administrator"]
    Browser["Browser"]

    subgraph Frontend["Frontend container"]
        Nginx["Nginx<br/>serves React + Vite app<br/>proxies /api"]
    end

    subgraph Backend["Backend container · Node.js / Express"]
        API["REST API"]
        Auth["JWT authentication<br/>role, company and assignment checks"]
        Controllers["Routes and controllers<br/>request validation"]
        Services["Application services<br/>grievances · routing · SLA · dashboard"]
        Worker["Escalation worker<br/>startup + every 30 seconds"]
        Files["Authorized file service"]
    end

    subgraph Data["Persistent Docker volumes"]
        Prisma["Prisma ORM"]
        DB[("PostgreSQL<br/>users · companies · packages · routing<br/>grievances · holidays · audit · outbox")]
        Uploads[("Uploads volume<br/>attachments and acknowledgement PDFs")]
    end

    Scheduler["Optional external scheduler<br/>CRON_SECRET"]

    Contractor --> Browser
    Officers --> Browser
    Admin --> Browser
    Browser -->|"UI and REST / JWT"| Nginx
    Nginx -->|" /api proxy "| API
    API --> Auth --> Controllers --> Services
    Services --> Prisma --> DB
    Worker --> Services
    Services --> Files --> Uploads
    Scheduler -->|"POST /api/internal/escalations/run"| API
```

- **Frontend:** React pages and components under `Frontend/src`; Axios adds the stored JWT to API requests. The browser presents the server-calculated SLA and role-appropriate actions; it is not the authority for access or state transitions.
- **Backend:** Express routes under `Backend/src/routes` authenticate requests and apply role checks. Controllers validate requests and delegate business operations to services. Prisma is the persistence layer.
- **Authentication and authorization:** Login returns a signed JWT. The API checks roles, company ownership, grievance assignment, and document access on protected operations.
- **SLA and escalation:** The backend calculates deadlines using the `Asia/Kolkata` calendar and database holidays. The escalation worker conditionally updates due grievances, records per-level officer breaches, and writes related audit/notification records transactionally. `POST /api/internal/escalations/run` is available to an external scheduler when `CRON_SECRET` is configured.
- **Documents:** The backend stores attachment and acknowledgement PDF bytes under `LOCAL_STORAGE_DIR` and proxies authorized downloads. Docker mounts this directory as a persistent volume. Database records keep file paths and metadata, not file contents.
- **Audit and notifications:** State changes are audited. In-app and email-channel notification entries are placed in the notification outbox; an outbox record does not by itself guarantee external email delivery.

## Data model

The Prisma schema is in `Backend/prisma/schema.prisma`; database changes are managed by the checked-in migrations.

| Model | Purpose and relationships |
|---|---|
| `Company` | Contractor organization. Has contractor users, packages, and grievances. |
| `User` | Login identity, password hash, and role (`CONTRACTOR`, `L1_OFFICER`, `L2_OFFICER`, `L3_OFFICER`, or `ADMIN`). Contractor and officer users reference a company; admins do not. |
| `Package` | Project/package owned by a contractor company. |
| `RoutingRule` | Unique mapping for each package/category to its L1, L2, and L3 officers. |
| `Grievance` | Core case record: submitter, company, package, category, content, status, saved officer assignments, SLA deadlines/pause state, closure rating, acknowledgement object path, and optional duplicate link. |
| `OfficerSlaBreach` | Records the grievance, officer, level, and breach time. A unique grievance/level constraint prevents duplicate breach records at that level. |
| `Note` / `Attachment` | Grievance communications and document metadata. `isInternal` controls whether the item is officer-only. |
| `Holiday` | Non-working date used by SLA calculations. |
| `AuditLog` | Actor, event, timestamp, and optional old/new JSON snapshots for a grievance or administrative event. |
| `NotificationOutbox` | Recipient, event, channel, message, and delivery timestamp for notification processing. |

## Workflow and assumptions

- Each contractor and officer login belongs to one `Company`; a company can have multiple accounts and packages.
- A grievance is routed using its package and category. Its L1/L2/L3 officer IDs are saved at submission, so later routing-rule edits do not change existing cases.
- SLA deadlines use India Standard Time. Sundays, second and fourth Saturdays, and configured holidays are non-working days; submissions after 6:00 PM IST begin their SLA on the next working day.
- Level 1 has a two-working-day acknowledgement target and a seven-working-day resolution target; Levels 2 and 3 use five working days for resolution. The clock pauses while the case is awaiting contractor information and resumes when the contractor responds.
- A missed L1 or L2 deadline records a breach for that level and escalates the grievance. A missed L3 deadline records the final-level breach and marks the grievance breached. Each officer-level breach is stored separately from the grievance's current/final status.
- Contractors can close a resolved grievance with a required 1–5 satisfaction rating. The contractor reopen window is 10 calendar days; automatic closure after the configured waiting period does not supply a contractor rating.
- Timestamps are stored as instants in the database and displayed in IST. The development test clock is available only with `NODE_ENV=development`.
- Admin-created accounts use an initial password supplied by the administrator. There is no email invitation or password-reset workflow in the current application.
- Internal notes and internal attachments are private to authorized officers/admins. The backend remains the authorization boundary even when the frontend hides an action.
- The notification outbox stores in-app/email-channel records; external email sending depends on a separate delivery integration.

## Validation and useful routes

Run backend tests:

```powershell
cd Backend
npm test
```

Build the frontend:

```powershell
cd Frontend
npm run build
```

Useful API routes include `POST /api/auth/login`, `GET /api/grievances`, `POST /api/grievances`, `GET /api/dashboard`, `POST /api/admin/users`, `POST /api/admin/routing`, `GET /api/admin/holidays`, `POST /api/admin/holidays`, `DELETE /api/admin/holidays/:id`, and `GET /api/admin/grievances/export`. See `Backend/README.md` for the fuller route list and deployment notes.

## Production notes

Local filesystem storage is suitable for the single-instance assignment setup. For multiple backend instances or production deployment, move files to shared object storage or a shared persistent filesystem. Use HTTPS, strong secrets, restricted CORS, production database credentials, and do not use demo accounts publicly. Review retention, account provisioning, password recovery, email delivery, and operational monitoring before deployment.


  this is good 