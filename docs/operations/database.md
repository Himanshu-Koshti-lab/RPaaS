# Database

RPaaS stores its data in PostgreSQL. It can use one of these databases:

| Mode | How to use it | Database |
|---|---|---|
| **PGaas** (default) | `npm run dev` and `npm run db:*` | `rpaas-dev-host-request-db` from [PGaas](https://github.com/Himanshu-Koshti-lab/PGaas), the same one the kind deployment uses. See [Database from PGaas](database-pgaas.md). |
| **Local** | `npm run up:postgres`, then `RPAAS_DB=local npm run dev` | Postgres in Docker, using the `DATABASE_URL` in `.env` |
| **Your own** | Set `DATABASE_URL` and run with `RPAAS_DB=local` | Any PostgreSQL 14+ (RDS, Cloud SQL, Supabase and so on). Add `?sslmode=require` if needed. |

In PGaas mode, `scripts/with-db.sh` reads the cluster's `rpaas-db` Secret and opens a port-forward on `localhost:15432`. The password is never printed or saved.

## Migrations

Migrations run **automatically when the server starts**. They run in order, under an advisory lock, and are recorded in `schema_migrations`. To change the schema, add a new migration in `server/src/db/migrations.ts`. Never edit a migration that has been released.

## Common tasks

| Task | How |
|---|---|
| SQL shell | `npm run db:psql`. No local `psql` is needed. |
| GUI client | Use the PGaas connection details with host `localhost` and port `15432`, while PGaas's `make db-port-forward` is running |
| Health check | http://localhost:4000/api/health/db |
| Import applications | `npm run db:import -- <file-or-folder>`. Existing applications are skipped unless you add `--replace`. |
| Back up | `npm run db:backup` writes `backups/rpaas-<date>-<time>.sql`. Back up `evidence/` too. |
| Restore | `npm run db:restore -- backups/<file>.sql` |

## Starting over

This **permanently deletes all data**, for the cluster and for local runs. Run `npm run db:backup` first.

- **PGaas:** go to PGaas → **Managed databases** → `rpaas-dev-host-request-db` → **wipe**, then restart the app (`kubectl -n infra-dev rollout restart deploy/rpaas`).
- **Local:** stop the app, then run:

  ```bash
  docker compose rm -sf postgres && docker volume rm rpaas_postgres-data && npm run up:postgres
  ```

## Tests

Database tests run in their own `rpaas_test` schema, which is dropped afterwards.

| Command | Database |
|---|---|
| `npm test` | None. Database tests are skipped. |
| `npm run test:db` | PGaas |
| `TEST_DATABASE_URL=postgres://rpaas:rpaas-dev-password@localhost:5432/rpaas npm test` | Docker Postgres |
