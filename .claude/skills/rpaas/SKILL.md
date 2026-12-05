---
name: rpaas
description: Run, test and change RPaaS (Release Page as a Service), the React + Express + Postgres app that gives each application release its own page and raises a ServiceNow RFC with DEV/QA evidence attached. Use when asked to start the app or its Docker services, work on applications, releases, evidence, RFCs or approvals, add a database migration, import application JSON, back up or restore the database, use the local ServiceNow mock, or debug sign-in, Postgres or live-update problems.
---

# RPaaS

Every release of a registered application gets a page at `/<app-id>/release/v<version>` with its window, rollback version, notes, DEV/QA evidence and the ServiceNow **RFC** (change request) that approves it. `docs/README.md` indexes the full reference (one topic per page); this file is the working summary.

## Layout

| Path | What |
|------|------|
| `client/` | React 18 + Vite, React Router 7 (`react-router`, not `react-router-dom`), TanStack Query. Pages in `client/src/pages/`, API calls in `client/src/api/`, hooks in `client/src/hooks/` |
| `server/src/app.ts` | Express app: helmet, sessions, rate limit, routes, static client in production |
| `server/src/routes/` | `auth`, `applications`, `changes` (RFCs), `meta`, `events` (server-sent events), `webhooks` (ServiceNow notifications, raw body, HMAC-checked) |
| `server/src/applications/` | `repository.ts` (Postgres reads/writes, one transaction + lock per change), `store.ts` (types, timezone math `zonedToUtc`, `releaseView`, image sniffing) |
| `server/src/servicenow/` | The only code that talks to ServiceNow: OAuth, Table API client, approvals |
| `server/src/db/` | Pool, numbered migrations (`migrations.ts`), migration runner, JSON import |
| `server/test/` | Vitest tests; `repository.test.ts` needs `TEST_DATABASE_URL` |
| `servicenow-mock/` | Dependency-free local ServiceNow (Table, Attachment, Stats, OAuth, signed webhooks) |
| `docs/application.template.json` | Application JSON format for import |

Git-ignored local data: `.env`, `evidence/`, `backups/`, `servicenow-mock/data/`, `client/dist/`. Never commit these.

## Running

Needs Node 20+ and Docker with Compose.

```bash
cp .env.example .env    # only if .env is missing; defaults target the local mock
npm install
npm run up              # Docker: local ServiceNow :8080 (rpaas-servicenow)
npm run up:postgres     # Docker Postgres :5432, only for RPAAS_DB=local (default DB is PGaas, see docs/operations/database.md)
npm run dev             # API :4000 + web :5173, auto-reload; migrations run on server start
```

Open http://localhost:5173 and sign in by email, no password: `abel.tuter@example.com`, `beth.anglin@example.com`, `david.loo@example.com`, `admin@example.com`.

Health: `/api/health`, `/api/health/db`, `/api/health/servicenow` on port 4000; mock status at http://localhost:8080/mock/health.

| Command | Does |
|---------|------|
| `npm test` | Vitest; DB tests skipped unless `TEST_DATABASE_URL` is set |
| `TEST_DATABASE_URL=postgres://rpaas:rpaas-dev-password@localhost:5432/rpaas npm test` | All tests; uses schema `rpaas_test` and drops it after |
| `npm run typecheck` | Server and client `tsc --noEmit` |
| `npm run build` then `npm start` | Production build served on :4000 |
| `npm run down` / `npm run logs` | Stop Docker services (data kept) / follow their logs |
| `npm run sn:reset` | Restore mock ServiceNow sample data |
| `npm run sn:local` | Run the mock without Docker |
| `npm run db:psql` | SQL shell |
| `npm run db:backup` | Dump to `backups/rpaas-<date>-<time>.sql` (no evidence images) |
| `npm run db:restore -- backups/<file>.sql` | Replace DB contents with a dump |
| `npm run db:import -- <file-or-folder> [--replace]` | Load application JSON; existing apps skipped unless `--replace` |

Before calling work done, run `npm run typecheck` and `npm test` (with `TEST_DATABASE_URL` if the change touches the repository or migrations).

**Destructive, ask first:** `npm run db:restore`, `db:import --replace`, `npm run sn:reset`, and `docker volume rm rpaas_postgres-data` (deletes all applications, releases and the audit log). Take `npm run db:backup` before any of them.

## Domain rules to keep intact

- **Release window:** default 10:00–14:00 on the planned date, entered in the release's timezone and stored both as entered and as UTC instants. A window that has already started (in the release timezone) is refused. End must be after start.
- **Rollback version** must differ from the release version; each release needs at least one note.
- **RFC only for prod:** required only when the application has an environment named `prod` (`environments.requires_rfc` is computed by the DB).
- **Evidence:** at least one DEV and one QA image before an RFC can be raised. PNG/JPEG/GIF/WebP checked by content, ≤10 MB, ≤20 per section, stored under `evidence/<app-id>/<version>/dev|qa/`. Once the RFC is raised, evidence is attached in ServiceNow and frozen.
- **One RFC per release;** its number is saved on the release and unique across releases. Correlation ID `rpaas:<app-id>:<version>`.
- **Approvals:** exactly two approvers, different active users, neither the requester. One `sysapproval_approver` record each. Both approve → Scheduled; one rejects → back to New. RFCs created outside RPaaS keep a single approve/reject.
- **Lifecycle steps can't be skipped** (Normal: New → Assess → Authorize → Scheduled → Implement → Review → Closed; Emergency/Standard skip Assess). Close needs a close code and notes; cancel needs a reason.
- **Reserved app IDs:** `api`, `webhooks`, `applications`, `rfcs`, `incidents`, `register`, `releases`, `login`, `new`, `edit`. IDs are lowercase letters, digits and dashes.
- Every change is written to `audit_log` with who did it.

## Making changes

- **Schema:** add a new numbered migration at the end of `server/src/db/migrations.ts`. Never edit a migration that has shipped. Mirror important rules as DB constraints, as the existing ones do.
- **ServiceNow calls** stay in `server/src/servicenow/`; credentials never go to the browser. Sanitize search text so it can't add encoded-query conditions, and only allow whitelisted fields to be written.
- **New API routes** go under `server/src/routes/`, mounted in `app.ts` behind `requireAuth`, with request validation (zod 4). Keep `/webhooks/servicenow` before the JSON parser.
- **New page URLs** must not collide with app IDs; add any new top-level segment to the reserved list.
- **Live updates** come from ServiceNow webhooks → server-sent events at `/api/events` → `client/src/hooks/useServerEvents.ts`.
- Update the matching page under `docs/` (README.md only for quick start; screenshots in `docs/screenshots/` if the UI changed) and bump `version` in `package.json` for user-visible changes.

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| "Could not prepare the database" | Postgres not running: `npm run up`; check `DATABASE_URL` |
| `password authentication failed for user "rpaas"` | `POSTGRES_PASSWORD` only applies when the volume is first created |
| Port 5432 in use | Another Postgres; stop it or remap the port in `docker-compose.yml` and `DATABASE_URL` |
| "No active ServiceNow user" at sign-in | Use a listed email; `npm run sn:reset` if mock data changed (ask first) |
| `/api/health/servicenow` 503 | Mock not running: `npm run up` or `npm run sn:local` |
| Live updates missing | API must be on :4000 for mock webhooks (`host.docker.internal:4000`); check `npm run logs` |
| Raise RFC disabled | Missing DEV or QA evidence, or the app has no `prod` environment |
| `permission denied … docker.sock` | User not in the `docker` group |
