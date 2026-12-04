# ResolveDesk — React Frontend

Frontend for the Contractor Grievance Redressal with SLA and Escalation project.

See the [project README](../README.md) for full-stack setup, architecture, data model, and assumptions.

## Included screens
- Public three-section landing page with a sign-in link
- Role-based login (Contractor, L1, L2, L3, Admin)
- Dashboard with ageing buckets, officer breach rates and working-day resolution metrics
- Grievance listing, search and status filter
- Contractor grievance submission form
- Grievance detail with IST acknowledgement/resolution deadlines, officer-only internal notes and attachments, audit trail and status actions
- Notifications
- Selectable administration tools for officer/contractor accounts, package creation, category/package routing, holidays and the development test clock
- Duplicate detection with a choice to link a new submission to an earlier case

## Requirements
- Node.js 20 or newer (Node.js LTS recommended)
- The companion Express backend running locally

## Run frontend

```bash
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:5173.

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`.

The default API URL is `http://localhost:5000/api`. Change `VITE_API_URL` in `.env` if your backend uses another address. Restart Vite after changing `.env`.

## Sign in

The public landing page links to sign-in; the login form does not prefill credentials. The current local development database has these demo accounts:

| Role | Email | Company name | Password |
|---|---|---|---|
| Contractor | `contractor@gmail.com` | `amazon` | `12345678` |
| Level 1 officer | `l1@gmail.com` | `amazon` | `12345678` |
| Level 2 officer | `l2@gmail.com` | `amazon` | `12345678` |
| Level 3 officer | `l3@gmail.com` | `amazon` | `12345678` |
| Admin | `admin@example.com` | Leave blank | `DemoAdmin@123` |

These are public development-only credentials; never use them in production or for real accounts. Contractor and officer sign-in requires the linked company name. A fresh database seeds only the admin account; the admin must create the contractor and officer accounts through Administration. See the project README to configure a private initial admin.

The backend exposes `GET /api/packages`; contractor accounts only see packages belonging to their company. If package lookup is unavailable, the form reports the error and allows a package ID to be entered manually.

## Notes
- Internal attachments are stored locally for development. Use private shared object storage before deploying multiple backend instances.
- The frontend only displays fields returned by the API. It does not calculate SLA deadlines in the browser.
- The backend validates role, ownership, assignment, allowed state transitions, and the contractor reopen window. The frontend only displays actions appropriate to the current state; server-side validation remains authoritative.
- Use HTTPS and configure CORS/authentication appropriately before any public deployment.
