# RPaaS — Release Page as a Service

Every application release gets its own page: when it ships, what's in it, how to roll it back, proof that it was tested, and the ServiceNow **RFC** that approves it.

Register an application, create a release, upload DEV and QA evidence, and raise the RFC in one click. RPaaS fills in the RFC and attaches the evidence.

**Watch the video** (65 seconds, with sound):

https://github.com/user-attachments/assets/24b41a01-cb3f-4af4-95e8-7b8f4452cd2f

| Dashboard | Release page | RFC |
|---|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Release page](docs/screenshots/release-page.png) | ![RFC](docs/screenshots/rfc.png) |
| Every release, with its status and next step | Progress, evidence, RFC and window | Lifecycle, approvals and activity |

**ⓘ About** (top right, or `#about`) shows how an application's release goes through RPaaS: a moving diagram of who talks to whom, the steps with copyable snippets, code examples and how each call is secured.

| The About page | Who talks to whom, in order |
|---|---|
| ![About: what RPaaS is and how to connect your app](docs/screenshots/about.png) | ![The moving diagram of the messages between your app and RPaaS](docs/screenshots/about-flow.gif) |

See all 13 screenshots on one page: [docs/screenshots.md](docs/screenshots.md).

## Quick start

**You need:**
- Node.js 20+.
- Docker with Compose. Your user must be in the `docker` group.
- `kubectl` pointing at the kind cluster where [PGaas](https://github.com/Himanshu-Koshti-lab/PGaas) runs.

The database is RPaaS's PostgreSQL database from PGaas, the same one the kind deployment uses.

```bash
git clone https://github.com/Himanshu-Koshti-lab/RPaaS.git && cd RPaaS
cp .env.example .env
npm install
make pgaas-token   # once: paste the app token from PGaas → Registry → issue token
make deploy        # once: PGaas delivers the database credentials (Secret rpaas-db)
npm run up         # local ServiceNow on :8080
npm run dev        # API on :4000, web app on http://localhost:5173, on the PGaas database
```

Open **http://localhost:5173** and sign in as `abel.tuter@example.com`. Sign-in needs no password in development. Then go to **Applications → Register application**.

`npm run dev` reads the database credentials from the cluster and opens a port-forward for you. You never copy a password. See [Database](docs/operations/database.md).

### Other ways to run it

| Goal | Command | Details |
|---|---|---|
| Run without a cluster (Postgres in Docker) | `npm run up:postgres`, then `RPAAS_DB=local npm run dev` | [Database](docs/operations/database.md) |
| Open the kind deployment | `make port-forward` → http://localhost:8101 | [Deployment](docs/operations/deployment.md) |
| Run the container image only | `docker compose --profile app up -d --build` → http://localhost:4000 | [Deployment](docs/operations/deployment.md) |
| Production build | `npm run build && npm start` → http://localhost:4000 | [Commands](docs/reference/commands.md) |

Run `npm test` for the tests and `npm run typecheck` to type-check.

## Documentation

| | |
|---|---|
| **Use it** | [Features and screenshots](docs/guides/features.md) · [Release workflow](docs/guides/release-workflow.md) · [RFCs and approvals](docs/guides/rfcs-and-approvals.md) |
| **Configure it** | [Configuration and credentials](docs/reference/configuration.md) · [Commands](docs/reference/commands.md) |
| **Run it** | [Database](docs/operations/database.md) · [ServiceNow](docs/operations/servicenow.md) · [Deployment](docs/operations/deployment.md) · [Troubleshooting](docs/operations/troubleshooting.md) |
| **Understand it** | [Architecture and security](docs/reference/architecture.md) · [Data model](docs/reference/data-model.md) |

For the full index and roadmap, see [docs/](docs/README.md). [platform-docs](https://github.com/Himanshu-Koshti-lab/platform-docs) shows how to run RPaaS together with [PGaas](https://github.com/Himanshu-Koshti-lab/PGaas) and [monitoring-infrastructure](https://github.com/Himanshu-Koshti-lab/monitoring-infrastructure), and [how apps use the platforms, with charts](https://github.com/Himanshu-Koshti-lab/platform-docs/blob/main/docs/app-integration-flow.md).
