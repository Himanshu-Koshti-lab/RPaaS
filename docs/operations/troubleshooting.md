# Troubleshooting

| Problem | Fix |
|---|---|
| `permission denied … docker.sock` | Run `sudo usermod -aG docker $USER`, then log out and back in. |
| "No active ServiceNow user" at sign-in | Use a [development email](../reference/configuration.md#development-credentials). If the data was changed, run `npm run sn:reset`. |
| `pgaas-db: no Secret rpaas-db in the cluster yet` | Run `make deploy` once, or check `kubectl -n infra-dev logs deploy/rpaas -c pgaas-agent`. Without a cluster, use `RPAAS_DB=local`. |
| "Could not prepare the database" | PGaas is unreachable; check that the kind cluster is running. With `RPAAS_DB=local`, run `npm run up:postgres` and check `DATABASE_URL`. |
| Port 5432 or 8080 is in use | Stop the other service, or change the published port in a `docker-compose.override.yml`. |
| `password authentication failed for user "rpaas"` | `POSTGRES_PASSWORD` is applied only when the volume is first created. Use the original password, or [start over](database.md#starting-over). |
| Applications page is empty | Load your JSON files: `npm run db:import -- <folder>`. |
| `/api/health/servicenow` returns 503 | Start the local ServiceNow with `npm run up` or `npm run sn:local`. |
| Live updates don't appear | The API must run on port 4000 for notifications to reach it. Check `npm run logs`. |
| **Raise RFC** is disabled | Upload both DEV and QA evidence first. Applications without a `prod` environment don't need an RFC. |

## Agent errors in kind

| Agent log says | Fix |
|---|---|
| `PGaas answered 403 … not in registry` | Merge the registry entry, then click PGaas → Registry → **sync now**. |
| `PGaas answered 401` | The token is wrong or revoked. Get a new one, then run `make pgaas-token`. |
| `PGaas answered 503` / `PGaas unreachable` | PGaas is starting. The agent retries on its own. |
