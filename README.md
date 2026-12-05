# RPaaS — Release Page as a Service

Every application release gets its own page: when it ships, what's in it, how to roll it back, proof that it was tested, and the ServiceNow **RFC** that approves it.

Register an application, create a release, upload DEV and QA evidence, and raise the RFC in one click. RPaaS fills in the RFC and attaches the evidence.

| Dashboard | Release page | RFC |
|---|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Release page](docs/screenshots/release-page.png) | ![RFC](docs/screenshots/rfc.png) |
| Every release, with its status and next step | Progress, evidence, RFC and window | Lifecycle, approvals and activity |

## Quick start

**You need:** Node.js 20+ and Docker with Compose. Your user must be in the `docker` group.

```bash
git clone https://github.com/Himanshu-Koshti-lab/RPaaS.git && cd RPaaS
cp .env.example .env
npm install
npm run up                    # local ServiceNow on :8080
npm run up:postgres           # Postgres on :5432
RPAAS_DB=local npm run dev    # API on :4000, web app on http://localhost:5173
```

Open **http://localhost:5173** and sign in as `abel.tuter@example.com`. Sign-in needs no password in development. Then go to **Applications → Register application**.

### Other ways to run it

| Goal | Command | Details |
|---|---|---|
| Use RPaaS's database from PGaas, which the kind deployment also uses | `npm run dev` without `RPAAS_DB=local` | [Database](docs/operations/database.md) |
| Run the container image only | `docker compose --profile app up -d --build` → http://localhost:4000 | [Deployment](docs/operations/deployment.md) |
| Deploy to a local kind cluster | `make pgaas-token`, then `make deploy` and `make port-forward` → http://localhost:8101 | [Deployment](docs/operations/deployment.md) |
| Production build | `npm run build && npm start` → http://localhost:4000 | [Commands](docs/reference/commands.md) |

Run `npm test` for the tests and `npm run typecheck` to type-check.

## Documentation

| | |
|---|---|
| **Use it** | [Features and screenshots](docs/guides/features.md) · [Release workflow](docs/guides/release-workflow.md) · [RFCs and approvals](docs/guides/rfcs-and-approvals.md) |
| **Configure it** | [Configuration and credentials](docs/reference/configuration.md) · [Commands](docs/reference/commands.md) |
| **Run it** | [Database](docs/operations/database.md) · [ServiceNow](docs/operations/servicenow.md) · [Deployment](docs/operations/deployment.md) · [Troubleshooting](docs/operations/troubleshooting.md) |
| **Understand it** | [Architecture and security](docs/reference/architecture.md) · [Data model](docs/reference/data-model.md) |

For the full index and roadmap, see [docs/](docs/README.md). [platform-docs](https://github.com/Himanshu-Koshti-lab/platform-docs) shows how to run RPaaS together with [PGaas](https://github.com/Himanshu-Koshti-lab/PGaas) and [monitoring-infrastructure](https://github.com/Himanshu-Koshti-lab/monitoring-infrastructure).
