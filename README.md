# ParkFlow Backend

REST API for the ParkFlow parking management platform: authentication with roles, facilities and slots, vehicle entry, checkout and (simulated) payments, dashboard, reports and audit logs.

Stack: Node.js 22.13+ (including 24), Express, SQLite (built into Node, no native install), JWT, bcrypt, Zod, Helmet, Vitest.

## Quick start

```bash
npm install
cp .env.example .env        # Windows PowerShell: copy .env.example .env
npm run db:setup            # creates data/parkflow.db with schema and demo data
npm run dev                 # http://localhost:5000/api/health
```

Other scripts: `npm start`, `npm run db:reset`, `npm run lint`, `npm test`.

## Database choice

SQLite (Node's built-in `node:sqlite` module, so `npm install` needs no compiler or Python) was chosen because it is a real relational database with foreign keys, CHECK constraints, partial unique indexes and ACID transactions, and it needs no separate server, so the project installs and runs with one command. Those features are what the business rules need (one active session per vehicle or slot, one successful payment per session, atomic entry and payment). The data access layer is isolated in `src/services`, so moving to PostgreSQL or MySQL would mean changing SQL dialect details, not the API.

Setup files: `src/db/schema.sql` (tables, constraints, indexes), `src/db/seed.js` (sample data), `src/db/setup.js` (`npm run db:setup`, `--reset` to rebuild). Inspect the file with DB Browser for SQLite.

Tables: `roles`, `users`, `facilities`, `user_facilities`, `slots`, `vehicles`, `pricing_rules`, `parking_sessions`, `payments`, `audit_logs`.

```
roles 1-* users *-* facilities (user_facilities) 1-* slots
vehicles 1-* parking_sessions *-1 slots      parking_sessions 1-* payments
facilities 1-* pricing_rules                 users 1-* audit_logs
```

## Demo accounts (password `DemoPass24!`)

| Role | Email | Facilities |
|---|---|---|
| Attendant | jcee@parkflow.rw | Kigali Heights |
| Manager | manager@parkflow.rw | Kigali Heights |
| Cashier | cashier@parkflow.rw | Kigali Heights |
| Owner | owner@parkflow.rw | All facilities |

## Roles

| Capability | Owner | Manager | Attendant | Cashier |
|---|---|---|---|---|
| Create users | all roles | attendants, cashiers | no | no |
| Register vehicle entry | yes | yes | yes | no |
| Checkout (fee quote) | yes | yes | yes | yes |
| Cash payment | yes | yes | no | yes |
| Mobile Money payment | yes | yes | yes | yes |
| Confirm pending payment | yes | yes | no | yes |
| Void pending payment | yes | yes | no | no |
| Reports and payment list | yes | yes | no | yes |
| Audit logs | yes | yes | no | no |

Every request is also limited to the facilities assigned to the user (Owners see all).

## Security

JWT (HS256, 8 h) and bcrypt password hashing; Helmet headers; CORS allow-list from `CORS_ORIGINS`; rate limits (600 requests per 15 minutes, 10 login attempts per 15 minutes); Zod request validation; parameterised SQL only (no string-built queries from input); 100 KB JSON limit; photo uploads limited to JPG, PNG and WebP up to 5 MB; centralized error handler that hides internals; secrets only in environment variables (`.env` is git-ignored). In production the server refuses to start without a `JWT_SECRET` of 32+ characters.

## Tests

`npm test` runs 16 Vitest and Supertest tests against an in-memory database: login, token protection, role and facility restrictions, vehicle entry rules, checkout and fees, cash and Mobile Money flows, duplicate payment prevention, dashboard and health check.

## API documentation

* `docs/API.md` lists every endpoint, rule and example.
* Import `docs/ParkFlow.postman_collection.json` into Postman, run **Login (attendant)** first (it stores the token), then try the other requests. For role-specific calls, change the login body to another demo account.

## Deployment

Live backend (Render): https://parkflow-backend-tfe2.onrender.com

Health check: https://parkflow-backend-tfe2.onrender.com/api/health

Live frontend (Netlify): https://jcee-nsengiyumva-parkflow-day1.netlify.app

1. Push to GitHub and create a Web Service on Render (or Railway) from the repository: build `npm install`, start `npm start`.
2. Set environment variables: `NODE_ENV=production`, `JWT_SECRET` (long random string), `CORS_ORIGINS` (your frontend URL), `AUTO_SEED=true` for the first deploy so demo data is created, `DB_PATH` and `UPLOAD_DIR` on a persistent disk if your host offers one (free tiers reset local files on redeploy).
3. Check `GET /api/health`.

### Render blueprint

`render.yaml` in the repository root defines the web service on branch `day2-backend` (free plan, Node 22.13.1, health check `/api/health`, generated `JWT_SECRET`, `AUTO_SEED=true`).

1. In Render: **New > Blueprint**, select this repository and branch `day2-backend`.
2. When Render asks for `CORS_ORIGINS`, enter the Netlify frontend URL: `https://jcee-nsengiyumva-parkflow-day1.netlify.app`.
3. After deploy, open `https://parkflow-backend-tfe2.onrender.com/api/health` and confirm `database: up`.
4. Set the frontend `VITE_API_URL` to `https://parkflow-backend-tfe2.onrender.com/api`.

Note: the free plan has no persistent disk, so the SQLite file resets on redeploy or restart. `AUTO_SEED=true` recreates the schema and demo data on start.

## Frontend integration

The ParkFlow frontend repository is https://github.com/JCEE-git/Jcee_Nsengiyumva_ParkFlow_Day1 (branch `main`). Set its `VITE_API_URL` to this API (for example `http://localhost:5000/api`). The frontend signs in with `POST /auth/login`, sends the token in the `Authorization` header, registers vehicle entries with `POST /sessions`, and records exits with `POST /sessions/:id/checkout` plus `POST /sessions/:id/payments` (cash for Cashier/Manager/Owner, simulated Mobile Money for Attendant). See `docs/EVIDENCE.md` and `docs/Screenshots/integration-*.png` for tested integration evidence.

Work is on branch `day2-backend`. Use `CORS_ORIGINS` to allow the frontend origin in production.
