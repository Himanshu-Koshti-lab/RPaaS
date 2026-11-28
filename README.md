# RPaaS — Release Page as a Service

RPaaS gives every application release its own page: when it ships, what's in it, how to roll it back, the proof that it was tested, and the ServiceNow **Request for Change (RFC)** that approves it.

Register an application once, create a release, upload DEV and QA evidence, and raise the RFC in one click. The RFC is created in ServiceNow with the release details filled in and the evidence attached.

![Dashboard](docs/screenshots/dashboard.png)

---

## Features

- **Release pages:** one page per release at `/<app-id>/release/v<version>`. Each page shows a progress tracker, the release window in the release's timezone and yours, the rollback version, release notes, environments and ownership.
- **Dashboard:** every release with its window status, evidence, RFC state and next step. You can filter by Active, Needs action, Upcoming, In progress or Completed, and search.
- **Application registry:** register, edit and search applications. You can import an existing application JSON file.
- **DEV and QA evidence:** upload screenshots for each release. Both are required before an RFC can be raised, and both are attached to the RFC in ServiceNow.
- **RFCs:** a ServiceNow change request is created from the release with its type, category, assignment group, window, notes, backout plan and evidence. The RFC's state then updates live on the page.
- **Prod-only RFCs:** an RFC is needed only when an application deploys to `prod`.
- **Default deployment window:** 10:00–14:00 on the planned date. It can be changed.
- **Incidents:** list, search, create, comment on and resolve ServiceNow incidents.
- **Live updates:** ServiceNow changes are pushed to the browser as they happen.
- **Local ServiceNow:** a built-in stand-in runs in Docker, so you can develop without a ServiceNow instance.
- **Postgres storage:** applications, releases, evidence details, sign-in sessions and an audit log are stored in Postgres, which also runs in Docker.

## Screenshots

| | |
|---|---|
| **Release page:** progress, evidence, RFC and window<br>![Release page](docs/screenshots/release-page.png) | **Evidence required before the RFC**<br>![Evidence required](docs/screenshots/release-evidence-required.png) |
| **Applications**<br>![Applications](docs/screenshots/applications.png) | **Application with its releases**<br>![Application](docs/screenshots/application.png) |
| **Register application**<br>![Register application](docs/screenshots/register-application.png) | **New release** (default 10:00–14:00 window)<br>![New release](docs/screenshots/new-release.png) |
| **Incidents**<br>![Incidents](docs/screenshots/incidents.png) | **Sign in**<br>![Sign in](docs/screenshots/login.png) |

---

## Quick start

**You need:** Node.js 20+ and Docker with Compose. Your user must be in the `docker` group (`sudo usermod -aG docker $USER`, then log out and back in).

```bash
git clone https://github.com/Himanshu-Koshti-lab/RPaaS.git && cd RPaaS
cp .env.example .env     # defaults point at the local ServiceNow
npm install
npm run up               # Postgres (:5432) and local ServiceNow (:8080) in Docker
npm run db:import        # one-off: load the sample applications from application/*.json
npm run dev              # app on http://localhost:5173 (creates the database tables on start)
```

Postgres needs Docker (or any Postgres 14+ that `DATABASE_URL` points to). The local ServiceNow can also run without Docker: `npm run sn:local`.

Open **http://localhost:5173** and sign in.

## Sign-in and credentials

**App sign-in** is by email for development, with no password. You can also click a development user on the sign-in page.

| Email | Name |
|---|---|
| `abel.tuter@example.com` | Abel Tuter |
| `beth.anglin@example.com` | Beth Anglin |
| `david.loo@example.com` | David Loo |
| `admin@example.com` | System Administrator |

**Local ServiceNow** (http://localhost:8080):

| | |
|---|---|
| OAuth client ID / secret | `mock-client-id` / `mock-client-secret` |
| Basic auth | `admin` / `admin` |
| Webhook secret | `shared-secret-for-hmac` |
| Status page | http://localhost:8080/mock/health |

These are local development values only.

---

## How a release works

1. **Register the application** under Applications → Register application. Enter the owner, repository, ServiceNow settings and environments.
2. **Create a release** from the application page. Enter the version, rollback version, date and window (default 10:00–14:00), timezone and notes.
3. **Upload DEV evidence:** screenshots of the build, deployment and smoke checks.
4. **Upload QA evidence:** screenshots of test runs and sign-off.
5. **Raise the RFC.** It's only needed when the application has a `prod` environment. Enter the justification, implementation plan, test plan, risk and impact; everything else is filled in from the release.
6. **Track approval and deployment.** The RFC state comes from ServiceNow live, and the release window moves from Upcoming to In progress to Completed.

### RFC rules

- An RFC is required only for applications with a **prod** environment. This is decided from the environment name; there's nothing to tick.
- At least one **DEV** and one **QA** image are required before the RFC can be raised.
- Images must be PNG, JPEG, GIF or WebP, up to 10 MB each and 20 per section. Files are checked by their content, not their extension.
- When the RFC is raised, the evidence is attached to it in ServiceNow and can no longer be changed.
- Only one RFC can be raised per release. Its number is saved on the release.

### What goes into the RFC

| ServiceNow field | Source |
|---|---|
| Short description | `[<application>] Release v<version>` |
| Description | Release notes, window, environments, configuration item, repository, owner and a link to the release page |
| Type, category, assignment group | The application's ServiceNow settings |
| Planned start and end | Release window, converted to UTC |
| Backout plan | Roll back to the rollback version (editable) |
| Justification, implementation plan, test plan, risk, impact | Entered when raising the RFC |
| Requested by | Signed-in user |
| Correlation ID | `rpaas:<app-id>:<version>` |
| Attachments | DEV and QA evidence images |

---

## Pages

| Page | URL |
|---|---|
| Dashboard | `/` |
| Applications | `/applications` |
| Register application | `/applications/register` |
| Application | `/applications/<app-id>` |
| Edit application | `/applications/<app-id>/edit` |
| New release | `/applications/<app-id>/releases/new` |
| Release page | `/<app-id>/release/v<version>` |
| Incidents | `/incidents` |

These application IDs are reserved because they clash with app URLs: `api`, `webhooks`, `applications`, `incidents`, `register`, `releases`, `login`, `new` and `edit`.

## Data

| Data | Stored in |
|---|---|
| Applications, environments, releases | Postgres tables `applications`, `environments`, `releases` |
| Evidence details (name, type, size, uploader) | Postgres table `evidence` |
| Evidence image files | Disk: `evidence/<app-id>/<version>/dev\|qa/` (git-ignored); also attached to the RFC in ServiceNow |
| Who changed what | Postgres table `audit_log` (registrations, edits, releases, evidence, RFCs), shown via `/api/applications/<app-id>/activity` |
| Sign-in sessions | Postgres table `session`, so restarts don't sign people out |
| Incidents, RFCs, users, groups | ServiceNow (read live, not copied) |

- **Tables are created automatically** when the server starts (or with `npm run db:migrate`). Migrations are versioned and recorded in `schema_migrations`.
- **Rules the database enforces:** environments named `prod` require an RFC; a release window must end after it starts; the rollback version must differ from the release version; each RFC number belongs to one release.
- **Concurrent changes** to applications are serialised with a database lock, so several server instances can run safely.
- **JSON files:** `application/*.json` (format in `templates/application.template.json`) are no longer read by the app. Load them with `npm run db:import`; add `-- --replace` to overwrite applications that already exist.

| Field | Meaning |
|---|---|
| `id`, `name`, `description` | Identity; `id` is used in URLs |
| `version`, `status` | Version currently in prod; active, deprecated or retired |
| `owner`, `repository`, `tags` | Ownership and code location |
| `servicenow` | Configuration item, assignment group, change type and category used for the RFC |
| `environments` | Name and URL of each environment. `requiresChangeRequest` is set automatically: true only for `prod` |
| `releases` | Each release has its version, planned date, rollback version, release window (start, end, timezone), notes, `requestForChange` (RFC number) and `evidence` |

---

## Local ServiceNow

ServiceNow is a hosted service and has no Docker image, so `servicenow-mock/` provides a stand-in. It runs in Docker through `docker compose` and has no dependencies. It emulates:

- **OAuth sign-in** (client credentials, password and refresh token) and basic auth.
- **Table API:** encoded queries, display values, field lists, paging and record counts.
- **Comments and work notes**, the **Stats API**, the **Attachment API** and **Service Catalog** ordering.
- **Signed change notifications** sent to the app, as a ServiceNow Business Rule would.

It comes with sample users, groups, incidents, change requests, catalog items and choice lists. Its data is kept in a Docker volume; run `npm run sn:reset` to restore the sample data.

### Using a real ServiceNow instance

Get a free Personal Developer Instance from developer.servicenow.com. Then:

1. Create an integration user with web service access and the `itil` role.
2. Under **System OAuth → Application Registry**, create an OAuth API endpoint for external clients and note its client ID and secret.
3. To get live updates, add a Business Rule on `change_request` and `incident` that POSTs signed change events to `<app-url>/webhooks/servicenow`. For local development, expose the app with a tunnel such as ngrok or Cloudflare Tunnel.
4. Update `.env` as in the table below.

## Configuration

Settings are read from `.env`; `.env.example` lists them all.

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | API server port | `4000` |
| `SESSION_SECRET` | Session cookie signing secret | (set your own) |
| `APP_BASE_URL` | Public URL of the app, used in RFC links | `http://localhost:5173` |
| `SN_INSTANCE_URL` | ServiceNow base URL | `http://localhost:8080` |
| `SN_CLIENT_ID`, `SN_CLIENT_SECRET` | OAuth client | mock values |
| `SN_GRANT_TYPE` | `client_credentials` or `password` | `client_credentials` |
| `SN_USERNAME`, `SN_PASSWORD` | Integration user, for the `password` grant | (empty) |
| `SN_WEBHOOK_SECRET` | Secret for verifying ServiceNow notifications | mock value |
| `SN_TIMEOUT_MS` | ServiceNow request timeout | `15000` |
| `DATABASE_URL` | Postgres connection | `postgres://rpaas:rpaas-dev-password@localhost:5432/rpaas` |
| `APPLICATIONS_DIR` | Folder read by `npm run db:import` | `./application` |
| `EVIDENCE_DIR` | Where evidence images are stored | `./evidence` |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the API (port 4000) and the web app (port 5173) with auto-reload |
| `npm run up` | Start Postgres and the local ServiceNow in Docker |
| `npm run db:up` / `npm run db:down` | Start or stop the Postgres container |
| `npm run db:migrate` | Create or update the database tables |
| `npm run db:import` | Load `application/*.json` into the database |
| `npm run db:psql` | Open a SQL shell on the Postgres container |
| `npm run sn:up` / `npm run sn:down` | Start or stop the local ServiceNow container |
| `npm run sn:logs` | Follow the local ServiceNow logs |
| `npm run sn:reset` | Restore the local ServiceNow sample data |
| `npm run sn:local` | Run the local ServiceNow without Docker |
| `npm test` | Run the tests (database tests run when `TEST_DATABASE_URL` is set) |
| `npm run typecheck` | Type-check the server and client |
| `npm run build` then `npm start` | Production build, served on one port (4000) |

## Architecture

- **Web app** (`client/`): React with Vite, React Router and TanStack Query.
- **API server** (`server/`): Express in TypeScript.
  - It's the only part that talks to ServiceNow, so credentials never reach the browser.
  - It validates every request.
  - It stores application and release data, and pushes ServiceNow changes to the browser.
  - In production it also serves the built web app.
- **Local ServiceNow** (`servicenow-mock/`): the Docker stand-in described above.
- **Database** (`server/src/db/`): Postgres connection, transactions, versioned migrations and the JSON import. `server/src/applications/repository.ts` reads and writes applications.
- **Files:** `evidence/` holds uploaded images, `application/` and `templates/` the JSON import files, and `docs/screenshots/` the README images.

## Security

- ServiceNow credentials stay on the server. Sessions use HTTP-only cookies.
- Every request is validated. Search text is cleaned so it can't add extra ServiceNow query conditions, and only allowed fields can be changed.
- ServiceNow notifications are rejected unless their signature matches the shared secret.
- Evidence must be a real image, and it can only be viewed by signed-in users.
- Requests are rate-limited and security headers are set.

**Before production:** replace the development email sign-in with single sign-on, keep secrets (including the database password) in a vault, move evidence images to object storage such as S3, and use Redis for live updates if you run more than one server.

## Troubleshooting

| Problem | Fix |
|---|---|
| `permission denied … docker.sock` | Add your user to the `docker` group (see Quick start) |
| "No active ServiceNow user" at sign-in | Use one of the emails above; run `npm run sn:reset` if the data was changed |
| Server exits with "Could not prepare the database" | Postgres isn't running: `npm run db:up`, then check `DATABASE_URL` in `.env` |
| `/api/health/servicenow` returns 503 | Local ServiceNow isn't running: `npm run sn:up` or `npm run sn:local` |
| Live updates don't appear | The API must run on port 4000 for local ServiceNow notifications to reach it; check `npm run sn:logs` |
| Raise RFC is disabled | Upload both DEV and QA evidence first. An application with no `prod` environment doesn't need an RFC |

## Roadmap

- Single sign-on (OIDC) instead of development sign-in
- Service Catalog requests from the UI
- Playwright end-to-end tests and monitoring dashboards
