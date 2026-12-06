# Commands

## npm

| Command | What it does |
|---|---|
| `npm run dev` | Starts the API (:4000) and the web app (:5173) with auto-reload, on the PGaas database. Prefix it with `RPAAS_DB=local` to use the Docker Postgres. |
| `npm run up` / `npm run down` | Starts or stops the local ServiceNow in Docker. Its data is kept. |
| `npm run up:postgres` | Starts a Postgres in Docker, for `RPAAS_DB=local` |
| `npm run logs` | Follows the Docker logs |
| `npm run db:psql` | Opens a SQL shell on the database in use |
| `npm run db:import -- <file-or-folder> [--replace]` | Loads application JSON files |
| `npm run db:backup` | Writes a SQL dump to `backups/` |
| `npm run db:restore -- <file>` | Restores a dump |
| `npm run sn:reset` | Restores the local ServiceNow sample data |
| `npm run sn:local` | Runs the local ServiceNow without Docker |
| `npm test` | Runs the tests. Database tests run only when `TEST_DATABASE_URL` is set. |
| `npm run test:db` | Runs all tests against the PGaas database |
| `npm run typecheck` | Type-checks the server and the client |
| `npm run build`, then `npm start` | Builds for production and serves on port 4000 |

## make (kind cluster)

| Command | What it does |
|---|---|
| `make pgaas-token` | Stores the PGaas app token. Run it once; the token is not echoed. |
| `make deploy` | Builds the images, loads them into kind, creates the Secrets, applies the manifests and waits for them |
| `make port-forward` | Opens http://localhost:8101 |
| `make status` | Shows pods, services, volumes and which database was delivered |
| `make undeploy` | Deletes RPaaS, the local ServiceNow, their volumes and keys. The shared `infra-dev` namespace and the database in PGaas stay. |

See [Deployment](../operations/deployment.md) for details.
