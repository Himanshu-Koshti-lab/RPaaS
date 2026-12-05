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
- **RFC management:** list and search change requests, then move each one through its lifecycle: assess, request approval, approve or reject, schedule, implement, review, and close or cancel. You can also assign RFCs and add comments or work notes, and see their evidence attachments.
- **Live updates:** ServiceNow changes are pushed to the browser as they happen.
- **Local ServiceNow:** a built-in stand-in runs in Docker, so you can develop without a ServiceNow instance.
- **Postgres storage:** applications, releases, evidence details, sign-in sessions and an audit log are stored in PostgreSQL 17, which also runs in Docker. Tables are created automatically, and backup and restore are one command each.

## Screenshots

| | |
|---|---|
| **Release page:** progress, evidence, RFC and window<br>![Release page](docs/screenshots/release-page.png) | **Evidence required before the RFC**<br>![Evidence required](docs/screenshots/release-evidence-required.png) |
| **Applications**<br>![Applications](docs/screenshots/applications.png) | **Application with its releases**<br>![Application](docs/screenshots/application.png) |
| **Register application**<br>![Register application](docs/screenshots/register-application.png) | **New release** (default 10:00–14:00 window)<br>![New release](docs/screenshots/new-release.png) |
| **Approver's view:** approve or reject with a comment<br>![Approvals pending](docs/screenshots/approvals-pending.png) | **Approved by both approvers**<br>![Approvals approved](docs/screenshots/approvals-approved.png) |
| **RFC:** lifecycle, plans, evidence and activity<br>![RFC](docs/screenshots/rfc.png) | **Sign in**<br>![Sign in](docs/screenshots/login.png) |

---

## Using RPaaS with PGaas and monitoring

To run a Spring Boot or Node.js project on RPaaS, [PGaas](https://github.com/Himanshu-Koshti-lab/PGaas) and [monitoring-infrastructure](https://github.com/Himanshu-Koshti-lab/monitoring-infrastructure) together, see **[platform-docs](https://github.com/Himanshu-Koshti-lab/platform-docs)**. Its [RPaaS guide](https://github.com/Himanshu-Koshti-lab/platform-docs/blob/main/docs/rpaas.md) covers the application file, releases and evidence taken from Grafana and PGaas.

## Quick start

**You need:** Node.js 20+, Docker with Compose, and `kubectl` pointing at the kind cluster where [PGaas](https://github.com/Himanshu-Koshti-lab/PGaas) runs and RPaaS was deployed once (`make deploy`, see [Kubernetes (kind)](#kubernetes-kind)). Your user must be in the `docker` group (`sudo usermod -aG docker $USER`, then log out and back in).

```bash
git clone https://github.com/Himanshu-Koshti-lab/RPaaS.git && cd RPaaS
cp .env.example .env     # defaults point at the local ServiceNow
npm install
npm run up               # local ServiceNow (:8080) in Docker
npm run dev              # app on http://localhost:5173, on RPaaS's PGaas database (tables are created on start)
```

The database is **RPaaS's PostgreSQL database from PGaas**, the same one the kind deployment uses: see [Postgres](#postgres). No cluster at hand? `npm run up:postgres`, then `RPAAS_DB=local npm run dev` uses a Postgres in Docker instead. The local ServiceNow can also run without Docker: `npm run sn:local`.

Open **http://localhost:5173**, sign in, and use **Applications → Register application** to add your first application.

## Sign-in and credentials

**App sign-in** is by email for development, with no password. You can also click a development user on the sign-in page.

| Email | Name |
|---|---|
| `abel.tuter@example.com` | Abel Tuter |
| `beth.anglin@example.com` | Beth Anglin |
| `david.loo@example.com` | David Loo |
| `admin@example.com` | System Administrator |

**Postgres:** RPaaS's database comes from PGaas (`rpaas-dev-host-request-db`), and its password is never written down: `npm run db:psql` opens a shell, and PGaas → **Managed databases** → **connection details** shows it to admins. See [Postgres](#postgres).

With `RPAAS_DB=local`, the Docker Postgres (`npm run up:postgres`):

| | |
|---|---|
| Host / port | `localhost` / `5432` |
| Database | `rpaas` |
| User / password | `rpaas` / `rpaas-dev-password` (override with `POSTGRES_PASSWORD`) |
| Connection URL | `postgres://rpaas:rpaas-dev-password@localhost:5432/rpaas` |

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

From registering an application to a completed release, including the ServiceNow RFC and its two approvals:

```mermaid
flowchart LR
    A(["Register application<br/>owner · repository · ServiceNow settings · environments"])
    A --> B["Create release<br/>version · rollback version · window, default 10:00–14:00"]
    B --> C["Upload DEV evidence"]
    B --> D["Upload QA evidence"]
    C --> E{"Deploys to prod?"}
    D --> E

    E -- "No" --> F["No RFC needed:<br/>deploy in the release window"]
    F --> Z(["Release complete"])

    E -- "Yes" --> H["Raise RFC<br/>choose 2 approvers · evidence attached · raised by you"]

    subgraph SN["ServiceNow RFC · managed from the release page and the RFCs page"]
        direction LR
        H --> I["Authorize<br/>waiting for 2 approvals"]
        I --> J{"Each approver<br/>decides, with a comment"}
        J -- "both approve" --> L["Scheduled"]
        J -- "one rejects" --> K["Back to New"]
        K -- "request approval again" --> I
        L --> M["Implement<br/>deploy in the release window"]
        M --> N["Review · optional"]
        M --> O["Close RFC<br/>Successful · with issues · Unsuccessful"]
        N --> O
        X["Any open RFC can be canceled, with a reason"]
    end

    O --> Y(["Release complete<br/>next step: None"])

    classDef note fill:#fff8e1,stroke:#e0b100,stroke-dasharray:4 3,color:#5c4500
    class X note
```

1. **Register the application** under Applications → Register application. Enter the owner, repository, ServiceNow settings and environments.
2. **Create a release** from the application page. Enter the version, rollback version, date and window (default 10:00–14:00), timezone and notes. The window must start in the future, judged in the release timezone: a window that has already started is refused.
3. **Upload DEV evidence:** screenshots of the build, deployment and smoke checks.
4. **Upload QA evidence:** screenshots of test runs and sign-off.
5. **Raise the RFC.** It's only needed when the application has a `prod` environment. Enter the justification, implementation plan, test plan, risk and impact, and choose **two approvers**; everything else is filled in from the release. You are recorded as the person who raised it.
6. **Approvers decide on the release page.** Each approver signs in, opens the release page and approves or rejects with a comment. When both approve, the RFC is scheduled.
7. **Manage the RFC** on the **RFCs** page: move it through assessment, approval, implementation and review, then close it with the outcome.
8. **Track deployment.** The release window moves from Upcoming to In progress to Completed, and RFC changes show up live.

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

### Managing RFCs

Open **RFCs** in the top bar, or click **Manage RFC** on a release page. The list shows RFCs raised by RPaaS by default; switch to **All change requests** to see every change request in ServiceNow. Filter by state, or search by number or summary.

Each RFC moves through ServiceNow's change lifecycle. The steps depend on the change type:

| Type | Lifecycle |
|---|---|
| Normal | New → Assess → Authorize → Scheduled → Implement → Review → Closed |
| Emergency | New → Authorize → Scheduled → Implement → Review → Closed |
| Standard | New → Authorize → Scheduled → Implement → Review → Closed |

RFCs raised from a release start in **Authorize**, waiting for their two approvers.

| Action | When | Effect |
|---|---|---|
| Next step (e.g. **Start assessment**, **Request approval**, **Start implementation**) | RFC is open | Moves it one step; steps can't be skipped |
| **Approve** | In Authorize; only the RFC's approvers, once each; comment optional | When both approvers have approved, the RFC is approved and moves to Scheduled |
| **Reject** | In Authorize; only the RFC's approvers; needs a reason | The RFC is rejected and goes back to New; the other approval is no longer needed. **Request approval** again asks the same approvers |
| **Close RFC** | Once implementation is done (Implement or Review); needs a close code (Successful, Successful with issues, Unsuccessful) and notes | Closes it with the outcome; Review is optional |
| **Cancel RFC** | Any open state; needs a reason | Cancels it |
| Assign, comment, work note | While open | Saved in ServiceNow |

Every action is recorded in the release's audit log. Approvals, rejections, comments and work notes include the name of the person who made them, because RPaaS writes to ServiceNow as its integration user.

### Approvals

- **Choosing approvers:** when raising an RFC you choose **two approvers**. They must be two different active people, and neither can be you.
- **Where approvals live:** RPaaS creates one ServiceNow approval record per approver (table `sysapproval_approver`, linked to the change request).
- **Deciding:** approvers approve or reject from the **release page** or the **RFC page**. Each decision and its comment is saved on the approval record and as a work note on the RFC.
- **Who raised it** is shown on the release page and in the dashboard's **Raised by** column. The dashboard's **Approval** column shows progress: *Pending 1/2*, *Approved 2/2* or *Rejected*.
- **Change requests created outside RPaaS** have no approval records, so they keep a single approve/reject that any signed-in user can use.

> On a real ServiceNow instance, approval records are usually managed by approval rules or workflows. If your instance controls approvals itself, let it create the approval records and use RPaaS only to show and decide them.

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
| RFCs | `/rfcs` |
| RFC | `/rfcs/<sys_id>` |

These application IDs are reserved because they clash with app URLs: `api`, `webhooks`, `applications`, `rfcs`, `incidents`, `register`, `releases`, `login`, `new` and `edit`.

## Data

| Data | Stored in |
|---|---|
| Applications, environments, releases | Postgres |
| Evidence details (file name, type, size, uploader) | Postgres |
| Evidence image files | Disk: `evidence/<app-id>/<version>/dev\|qa/` (git-ignored); also attached to the RFC in ServiceNow |
| Who changed what | Postgres audit log, readable at `/api/applications/<app-id>/activity` |
| Sign-in sessions | Postgres, so restarts don't sign people out |
| RFCs (change requests), their comments and attachments, users, groups | ServiceNow (read live, not copied) |

### Application fields

| Field | Meaning |
|---|---|
| `id`, `name`, `description` | Identity; `id` is used in URLs |
| `version`, `status` | Version currently in prod; active, deprecated or retired |
| `owner`, `repository`, `tags` | Ownership and code location |
| `servicenow` | Configuration item, assignment group, change type and category used for the RFC |
| `environments` | Name and URL of each environment. An RFC is required only for `prod` |
| `releases` | Each release has its version, planned date, rollback version, release window (start, end, timezone), notes, RFC number and evidence |

---

## Postgres

RPaaS stores everything in **PostgreSQL**, in a database it gets from [PGaas](https://github.com/Himanshu-Koshti-lab/PGaas): `rpaas-dev-host-request-db`. Nobody creates it or handles its password ([how it works, with flow charts](docs/database.md)):

- **In Kubernetes**, pgaas-agent receives the credentials from PGaas and writes `DATABASE_URL` to the Secret `rpaas-db`, which the app reads.
- **On your machine**, `npm run dev` and every `npm run db:*` command run through `scripts/with-db.sh`. It reads that Secret from the cluster, opens a port-forward to PGaas's PostgreSQL on `localhost:15432` (or reuses one), and sets `DATABASE_URL` for the command. The password is never printed or written to a file. So local runs and the cluster share the same data.
- **`RPAAS_DB=local`** uses `DATABASE_URL` from `.env` instead: the Docker Postgres from `npm run up:postgres` (volume `rpaas_postgres-data`), or any other Postgres.

### Tables

| Table | Holds | Notes |
|---|---|---|
| `applications` | One row per application: details, owner, repository, ServiceNow settings, tags | `id` must be lowercase letters, digits and dashes |
| `environments` | Each application's environments, in order | `requires_rfc` is computed by the database: true only for `prod` |
| `releases` | One row per release: planned date, rollback version, notes, RFC number | The window is stored both as entered (local time plus timezone) and as exact instants, used for sorting |
| `evidence` | Details of each DEV/QA image | Deleted automatically with its release |
| `audit_log` | Who did what and when: registrations, edits, releases, evidence, RFCs | Includes extra details for each action |
| `session` | Sign-in sessions | Expired sessions are removed every 15 minutes |
| `schema_migrations` | Which migrations have run | |

**Rules the database enforces:**
- the release window must end after it starts;
- the rollback version must differ from the release version;
- each release needs at least one note;
- an RFC number can belong to only one release;
- application IDs and evidence types must be valid.

Deleting an application removes its environments, releases and evidence details.

### Migrations

- Tables are created and updated **automatically when the server starts**.
- Migrations are numbered, run in order, and are recorded in `schema_migrations`.
- A lock makes sure only one server applies them, even if several start at once.
- To change the schema, add a new migration in `server/src/db/migrations.ts`. Never edit one that has already been released.

### Importing JSON files

Applications can be loaded from JSON files in the format of `docs/application.template.json`. Use **Import JSON** on the Register application page for one file, or `db:import` for one or many:

| Command | What it does |
|---|---|
| `npm run db:import -- <file-or-folder> [...]` | Adds applications that aren't in the database yet (every `.json` in a folder); existing ones are skipped |
| `npm run db:import -- <file-or-folder> --replace` | Also overwrites applications that already exist |

Invalid files are reported and skipped, and the command then exits with an error. Every import is recorded in the audit log.

### Connecting

| Tool | How |
|---|---|
| SQL shell | `npm run db:psql` (runs `psql` from the `postgres:17-alpine` image, so no local client is needed) |
| GUI (DBeaver, pgAdmin, TablePlus, DataGrip) | PGaas → **Managed databases** → `rpaas-dev-host-request-db` → **connection details**, with PGaas's `make db-port-forward` running (host `localhost`, port `15432`) |
| Health check | http://localhost:4000/api/health/db |

### Backup and restore

| Command | What it does |
|---|---|
| `npm run db:backup` | Writes a full SQL dump to `backups/rpaas-<date>-<time>.sql` (git-ignored) |
| `npm run db:restore -- backups/<file>.sql` | Replaces the database contents with that dump |

Both work on whichever database is in use (PGaas, or `.env` with `RPAAS_DB=local`), with `pg_dump` and `psql` from the `postgres:17-alpine` image. Backups don't include evidence image files. Back up the `evidence/` folder alongside them.

### Starting over

To delete all data and start with empty tables: PGaas → **Managed databases** → `rpaas-dev-host-request-db` → **wipe**, then restart the app (in kind: `kubectl -n rpaas rollout restart deploy/rpaas`). The tables are recreated when the server starts. Wipe keeps the database, its login and password, so nothing else changes.

**This permanently deletes all applications, releases and the audit log, for the cluster and local runs alike.** Take a backup first (`npm run db:backup`) if you might need them.

With `RPAAS_DB=local`: stop the app, run `docker compose rm -sf postgres && docker volume rm rpaas_postgres-data`, then `npm run up:postgres`.

### Using your own Postgres

Any PostgreSQL 14 or newer works, for example a managed service like RDS, Cloud SQL, Azure or Supabase.
1. Create an empty database and a user that owns it.
2. Set `DATABASE_URL` in `.env` (add `?sslmode=require` if the provider requires SSL), and run with `RPAAS_DB=local`. In Kubernetes, put `DATABASE_URL` in the Secret the app reads instead of `rpaas-db`.
3. Start the server. The tables are created automatically.
4. Run `npm run db:import -- <file-or-folder>` if you have application JSON files to load.

### Database tests

The repository tests need a database, and run only when `TEST_DATABASE_URL` is set. They use their own schema (`rpaas_test`) and delete it afterwards, so they never touch your data:

| Command | |
|---|---|
| `npm test` | Runs the tests; database tests are skipped |
| `npm run test:db` | Runs all tests against the PGaas database (in the `rpaas_test` schema, which is dropped afterwards) |
| `TEST_DATABASE_URL=postgres://rpaas:rpaas-dev-password@localhost:5432/rpaas npm test` | Runs all tests against the Docker Postgres (`npm run up:postgres`) |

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
3. To get live updates, add a Business Rule on `change_request` that POSTs signed change events to `<app-url>/webhooks/servicenow`. For local development, expose the app with a tunnel such as ngrok or Cloudflare Tunnel.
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
| `DATABASE_URL` | Postgres connection. Set for you from PGaas by `npm run dev` and in Kubernetes; the `.env` value is used with `RPAAS_DB=local` | `postgres://rpaas:rpaas-dev-password@localhost:5432/rpaas` |
| `RPAAS_DB` | `local`: use `.env`'s `DATABASE_URL` instead of the PGaas database (scripts only) | (PGaas) |
| `POSTGRES_PASSWORD` | Password for the Docker Postgres (read by `docker compose`; keep `DATABASE_URL` in step) | `rpaas-dev-password` |
| `EVIDENCE_DIR` | Where evidence images are stored | `./evidence` (`/data/evidence` in the container image) |
| `COOKIE_SECURE` | Session cookie `Secure` flag: `true`, `false` (plain-HTTP sign-in) or `auto` (follows `X-Forwarded-Proto`) | `true` when `NODE_ENV=production`, else `false` |

## Container image

The `Dockerfile` builds one image with the API and the built web app, served on port 4000. All settings come from the environment variables in [Configuration](#configuration); nothing secret is in the image.

```bash
docker build -t rpaas:1.7.0 .
docker compose --profile app up -d --build   # the app with its own Postgres + local ServiceNow → http://localhost:4000
```

The `app` compose profile is opt-in and self-contained: it runs the image with a Docker Postgres, for trying the image without a cluster. `npm run up` starts only the local ServiceNow. Stop `npm run dev` first, because both use port 4000.

What a Kubernetes deployment needs from the image:

| | |
|---|---|
| Port | `4000` (`PORT`) |
| Probes | liveness and readiness: `GET /api/health`. `/api/health/db` also checks Postgres; don't use it for liveness, or a database outage restarts every pod |
| User | UID/GID `1000`, so `runAsNonRoot: true` works; the filesystem can be read-only apart from `/data` |
| Storage | evidence images go to `/data/evidence`: mount a PersistentVolumeClaim at `/data` and set `fsGroup: 1000` so the app can write to it. With more than one replica it must be `ReadWriteMany` (or move evidence to object storage) |
| Secrets | `SESSION_SECRET`, `SN_CLIENT_SECRET`, `SN_WEBHOOK_SECRET` from a Secret; `DATABASE_URL` from the Secret pgaas-agent writes (`rpaas-db`) |
| Database | migrations run at start-up under an advisory lock, so several replicas can start together |
| TLS | terminate at the Ingress; the app trusts one proxy hop for `X-Forwarded-Proto`. Over plain HTTP (e.g. `kubectl port-forward`), set `COOKIE_SECURE=false` or sign-in will not stick |
| Shutdown | `tini` is PID 1, so SIGTERM stops the pod at once |

## Kubernetes (kind)

`deploy/` holds plain Kubernetes manifests that run RPaaS and the local ServiceNow in a local [kind](https://kind.sigs.k8s.io/) cluster (default name `learn`, see `KIND_CLUSTER` in the `Makefile`). The database comes from **[PGaas](https://github.com/Himanshu-Koshti-lab/PGaas)** in the same cluster ([flow charts](docs/database.md)):

1. PGaas's [`registry/databases.json`](https://github.com/Himanshu-Koshti-lab/PGaas/blob/main/registry/databases.json) lists `rpaas/dev`, with the address of the agent below.
2. A PGaas admin issues the app token (PGaas → **Registry** → **issue token**). Store it once with `make pgaas-token`; it asks for the token and does not echo it.
3. [pgaas-agent](https://github.com/Himanshu-Koshti-lab/PGaas/tree/main/agent) asks PGaas for the database. PGaas creates `rpaas-dev-host-request-db` and sends the credentials to the agent, which checks their signature and writes `DATABASE_URL` to the Secret `rpaas-db`.
4. RPaaS reads `DATABASE_URL` from that Secret. The pod waits until it exists, then starts and creates its tables.

```bash
make pgaas-token     # once: the app token from a PGaas admin
make deploy          # build both images → kind load → create secrets → kubectl apply → wait for the agent and the app
make port-forward    # → http://localhost:8101
make status          # pods, services, volumes, and which database was delivered
make undeploy        # deletes the rpaas namespace (the database stays in PGaas)
```

`make deploy` needs PGaas running in the cluster and the `pgaas-agent` image (`make agent-image` in the PGaas repo). If RPaaS does not start, `kubectl -n rpaas logs deploy/rpaas-pgaas-agent` says why (for example, a wrong token or a registry entry not merged yet).

| File | What it creates |
|---|---|
| `deploy/00-namespace.yaml` | the `rpaas` namespace that holds everything below |
| `deploy/15-servicenow-mock.yaml` | the local ServiceNow: Deployment, Service `servicenow` and a volume for its data |
| `deploy/20-app.yaml` | RPaaS: ConfigMap `rpaas-config`, Service `rpaas`, the evidence volume and the Deployment (reads `DATABASE_URL` from `rpaas-db`) |
| `deploy/30-pgaas-agent.yaml` | pgaas-agent: its ServiceAccount, a Role that may write only `rpaas-db`, its Service (the registry address) and Deployment |

Keys are not in git. `make secrets` (run by `make deploy`) creates the Secret `rpaas-secrets` once, with random values. Read one with `kubectl -n rpaas get secret rpaas-secrets -o jsonpath='{.data.SESSION_SECRET}' | base64 -d`. RPaaS runs as one replica, because the evidence volume is `ReadWriteOnce`. `COOKIE_SECURE` is `false` because port-forward is plain HTTP.

**Moving from 1.6.0:** RPaaS no longer runs its own Postgres, and `kubectl apply` does not delete the old one. Its data is not copied: if you need it, back it up first with `kubectl -n rpaas exec postgres-0 -- pg_dump -U rpaas -d rpaas --clean --if-exists --no-owner > old.sql` and load it with `npm run db:restore -- old.sql`. Then remove it: `kubectl -n rpaas delete statefulset/postgres service/postgres pvc/data-postgres-0`.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the API (port 4000) and the web app (port 5173) with auto-reload, on the PGaas database |
| `npm run up` / `npm run down` | Start or stop the local ServiceNow in Docker (data is kept) |
| `npm run up:postgres` | Start a Postgres in Docker, for `RPAAS_DB=local` |
| `npm run logs` | Follow the Docker logs (local ServiceNow, including notifications sent to the app) |
| `npm run db:import -- <file-or-folder>` | Load application JSON files into the database |
| `npm run db:backup` / `npm run db:restore -- <file>` | Back up or restore the database |
| `npm run db:psql` | Open a SQL shell on the database in use |
| `npm run sn:reset` | Restore the local ServiceNow sample data |
| `npm run sn:local` | Run the local ServiceNow without Docker |
| `npm test` | Run the tests (database tests run when `TEST_DATABASE_URL` is set) |
| `npm run test:db` | Run all tests, including database tests, against the PGaas database |
| `npm run typecheck` | Type-check the server and client |
| `npm run build` then `npm start` | Production build, served on one port (4000) |

## Architecture

- **Web app** (`client/`): React with Vite, React Router 7 and TanStack Query.
- **API server** (`server/`): Express in TypeScript.
  - It's the only part that talks to ServiceNow, so credentials never reach the browser.
  - It validates every request.
  - It stores application and release data, and pushes ServiceNow changes to the browser.
  - In production it also serves the built web app.
- **Local ServiceNow** (`servicenow-mock/`): the Docker stand-in described above.
- **Postgres:**
  - `server/src/db/` holds the connection, transactions, versioned migrations and the JSON import.
  - `server/src/applications/repository.ts` reads and writes applications.
  - Each change is saved in a single transaction, under a database lock, so several servers can run safely.
- **Files:** `evidence/` holds uploaded images; `docs/` holds the application file template and the README screenshots.

## Security

- ServiceNow credentials stay on the server. Sessions use HTTP-only cookies.
- Every request is validated. Search text is cleaned so it can't add extra ServiceNow query conditions, and only allowed fields can be changed.
- ServiceNow notifications are rejected unless their signature matches the shared secret.
- Evidence must be a real image, and it can only be viewed by signed-in users.
- Requests are rate-limited and security headers are set.
- Database queries are parameterised. The database itself also enforces the main rules, so bad data can't get in even through another route.

**Before production:** replace the development email sign-in with single sign-on, keep secrets (including the database password) in a vault, move evidence images to object storage such as S3, and use Redis for live updates if you run more than one server.

## Troubleshooting

| Problem | Fix |
|---|---|
| `permission denied … docker.sock` | Add your user to the `docker` group (see Quick start) |
| "No active ServiceNow user" at sign-in | Use one of the emails above; run `npm run sn:reset` if the data was changed |
| `pgaas-db: no Secret rpaas-db in the cluster yet` | Deploy RPaaS once (`make deploy`), or check `kubectl -n rpaas logs deploy/rpaas-pgaas-agent`. Without a cluster: `RPAAS_DB=local` |
| Server exits with "Could not prepare the database" | PGaas's PostgreSQL isn't reachable (is the kind cluster running?). With `RPAAS_DB=local`: `npm run up:postgres`, then check `DATABASE_URL` in `.env` |
| Port 5432 is already in use (`RPAAS_DB=local`) | Another Postgres is running. Stop it, or change the published port in `docker-compose.yml` (e.g. `"5433:5432"`) and the port in `DATABASE_URL` |
| `password authentication failed for user "rpaas"` | `POSTGRES_PASSWORD` only takes effect when the volume is first created. Use the original password, or start over (see Postgres → Starting over) |
| Applications page is empty after switching to Postgres | Load your old JSON files: `npm run db:import -- <folder>` |
| `/api/health/servicenow` returns 503 | Local ServiceNow isn't running: `npm run up` or `npm run sn:local` |
| Live updates don't appear | The API must run on port 4000 for local ServiceNow notifications to reach it; check `npm run logs` |
| Raise RFC is disabled | Upload both DEV and QA evidence first. An application with no `prod` environment doesn't need an RFC |

## Roadmap

- Single sign-on (OIDC) instead of development sign-in
- Service Catalog requests from the UI
- Playwright end-to-end tests and monitoring dashboards
