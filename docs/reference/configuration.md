# Configuration and credentials

Settings are read from `.env`. [`.env.example`](../../.env.example) lists all of them.

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | API port | `4000` |
| `SESSION_SECRET` | Signs session cookies | Set your own |
| `APP_BASE_URL` | Public URL of the app, used in RFC links | `http://localhost:5173` |
| `SN_INSTANCE_URL` | ServiceNow base URL | `http://localhost:8080` |
| `SN_CLIENT_ID`, `SN_CLIENT_SECRET` | OAuth client | Local ServiceNow values |
| `SN_GRANT_TYPE` | `client_credentials` or `password` | `client_credentials` |
| `SN_USERNAME`, `SN_PASSWORD` | Integration user, for the `password` grant | Empty |
| `SN_WEBHOOK_SECRET` | Verifies ServiceNow notifications | Local ServiceNow value |
| `SN_TIMEOUT_MS` | ServiceNow request timeout | `15000` |
| `DATABASE_URL` | Postgres connection. Used only with `RPAAS_DB=local`; otherwise it is set from PGaas. | `postgres://rpaas:rpaas-dev-password@localhost:5432/rpaas` |
| `RPAAS_DB` | `local` makes the scripts use `.env`'s `DATABASE_URL` instead of PGaas | PGaas |
| `POSTGRES_PASSWORD` | Password for the Docker Postgres. Keep it in step with `DATABASE_URL`. | `rpaas-dev-password` |
| `EVIDENCE_DIR` | Where evidence images are stored | `./evidence` (`/data/evidence` in the image) |
| `COOKIE_SECURE` | `true`, `false` or `auto` (follows `X-Forwarded-Proto`) | `true` in production, else `false` |

## Development credentials

These values are for local development only.

**Sign-in to the app** is by email, with no password:

| Email | Name |
|---|---|
| `abel.tuter@example.com` | Abel Tuter |
| `beth.anglin@example.com` | Beth Anglin |
| `david.loo@example.com` | David Loo |
| `admin@example.com` | System Administrator |

**Docker Postgres** (`RPAAS_DB=local`): `postgres://rpaas:rpaas-dev-password@localhost:5432/rpaas`

**PGaas database:** its password is never written down. Run `npm run db:psql` to open a SQL shell. Admins can see the password under PGaas → **Managed databases** → **connection details**.

**Local ServiceNow** (http://localhost:8080):

| | |
|---|---|
| OAuth client ID / secret | `mock-client-id` / `mock-client-secret` |
| Basic auth | `admin` / `admin` |
| Webhook secret | `shared-secret-for-hmac` |
| Status page | http://localhost:8080/mock/health |
