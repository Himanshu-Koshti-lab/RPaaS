# Architecture and security

```mermaid
flowchart LR
    B["Browser<br/>React app"] -- "REST + server-sent events" --> S["API server<br/>Express"]
    S --> PG[("Postgres")]
    S --> D[/"evidence/ on disk"/]
    S <-- "Table API · signed webhooks" --> SN["ServiceNow<br/>or the local stand-in"]
```

| Part | Path | Responsibility |
|---|---|---|
| Web app | `client/` | React, Vite, React Router 7 and TanStack Query |
| API server | `server/src/app.ts`, `routes/` | Validates requests, pushes live updates and, in production, serves the built web app |
| ServiceNow client | `server/src/servicenow/` | The only code that talks to ServiceNow, so its credentials never reach the browser |
| Applications | `server/src/applications/` | Reads and writes applications. Each change is one transaction, under a lock. |
| Database | `server/src/db/` | Connection pool, numbered migrations and JSON import |
| Local ServiceNow | `servicenow-mock/` | Dependency-free stand-in. See [ServiceNow](../operations/servicenow.md). |

## Security

- ServiceNow credentials stay on the server, and sessions use HTTP-only cookies.
- Every request is validated. Search text is cleaned, so it can't add ServiceNow query conditions, and only allowed fields can be changed.
- A ServiceNow notification is rejected unless its HMAC signature matches.
- Evidence files must be real images, and only signed-in users can see them.
- Requests are rate-limited, and security headers are set.
- Queries are parameterised, and the database enforces the main rules too.

**Before production:**

- Replace the development sign-in with SSO.
- Keep secrets in a vault.
- Move evidence to object storage.
- Use Redis for live updates if more than one server runs.
