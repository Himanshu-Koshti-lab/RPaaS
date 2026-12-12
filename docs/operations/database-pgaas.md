# RPaaS's database: PostgreSQL from PGaas

RPaaS does not run its own database. It gets a PostgreSQL database, `rpaas-dev-host-request-db`, from
[PGaas](https://github.com/Himanshu-Koshti-lab/PGaas):

- **in Kubernetes** through **pgaas-agent**, which runs next to it in the `infra-dev` namespace;
- **on your machine** (`npm run dev`, `npm run db:*`, `npm run test:db`) through a port-forward to the same
  database: see [On your machine](#on-your-machine).

`RPAAS_DB=local` switches the scripts to a Postgres in Docker (`npm run up:postgres`) for working without a
cluster. The full design, for any app, is in PGaas's
[docs/database-setup.md](https://github.com/Himanshu-Koshti-lab/PGaas/blob/main/docs/database-setup.md).

RPaaS needed **no code change** for this: it already read `DATABASE_URL`, which pgaas-agent writes.

## pgaas-agent as a sidecar

pgaas-agent runs **in RPaaS's pod**, as a native sidecar (an init container with `restartPolicy: Always`), not as a
Deployment of its own. It starts first; on the very first start RPaaS waits for the Secret `rpaas-db` that the agent
writes once PGaas delivers. Every RPaaS pod has its own agent; any of them can receive the delivery, and the
credentials stay the same when an agent asks again.

- **Only the agent has a Kubernetes token.** The pod runs as the ServiceAccount `rpaas-pgaas-agent` with
  `automountServiceAccountToken: false`; the projected volume `agent-sa` (token, CA, namespace) is mounted into the
  agent container alone.
- **The registry address did not change.** The Service `rpaas-pgaas-agent` selects the RPaaS pods and forwards its port
  8080 to the sidecar's port 9080 (not 8080: the agent shares the pod's network with the app), so
  `http://rpaas-pgaas-agent.infra-dev.svc.cluster.local:8080` still works.
- **The Service also routes to pods that are not Ready yet** (`publishNotReadyAddresses`). A pod is Ready only when
  the app is, and the app needs the Secret first: without this a first install could never receive the delivery.
- Logs: `kubectl -n infra-dev logs deploy/rpaas -c pgaas-agent`.


## Setting it up (once)

```mermaid
flowchart TD
    A["PGaas repo: registry/databases.json lists<br/>rpaas / dev → rpaas-pgaas-agent"] --> B["PGaas admin: Registry →<br/>issue token for rpaas/dev"]
    B --> C["make pgaas-token<br/>(stores it in Secret rpaas-pgaas-token,<br/>not echoed)"]
    C --> D["make deploy"]
    D --> E["deploy/base/pgaas-agent.yaml<br/>agent + Role + Service"]
    D --> F["deploy/base/app.yaml<br/>RPaaS pod"]
    E --> G(["Agent fetches the database<br/>and writes Secret rpaas-db"])
    F --> H["Pod waits for rpaas-db"]
    G --> I(["RPaaS starts, runs its migrations ✓"])
    H --> I
```

## What happens on `make deploy`

```mermaid
sequenceDiagram
    autonumber
    participant M as make deploy
    participant Agent as rpaas-pgaas-agent
    participant PGaas
    participant S as Secret rpaas-db
    participant App as RPaaS pod
    participant PG as PostgreSQL

    M->>Agent: apply 30-pgaas-agent.yaml
    M->>App: apply base/app.yaml
    Note over App: CreateContainerConfigError:<br/>waiting for rpaas-db
    Agent->>PGaas: POST /api/v1/databases/rpaas/dev (token)
    PGaas-->>Agent: 202
    PGaas->>PG: create rpaas-dev-host-request-db + its login
    PGaas->>Agent: signed credentials
    Agent->>Agent: check signature and timestamp
    Agent->>S: write DATABASE_URL (and PG*, SPRING_DATASOURCE_*)
    S-->>App: DATABASE_URL → container starts
    App->>PG: migrations under an advisory lock (first start creates the tables)
    M-->>M: rollout complete → make port-forward
```

In kind this takes about 10 seconds the first time (PGaas creates the database), and about a second after
that. If the pod keeps waiting, the agent's log says why:

```bash
kubectl -n infra-dev logs deploy/rpaas -c pgaas-agent
make status        # ends with "database: rpaas-dev-host-request-db" once delivered
```

| Agent log says | Do this |
|---|---|
| `PGaas answered 403 … not in registry` | the registry entry is not merged yet, or PGaas has not read it (PGaas → Registry → **sync now**) |
| `PGaas answered 401` | wrong or revoked token: get a new one from a PGaas admin, then `make pgaas-token` |
| `PGaas answered 503` / `PGaas unreachable` | PGaas is starting or not running; the agent retries by itself |

## On your machine

PGaas sends credentials only to the agent inside the cluster, so your machine does not ask PGaas itself. It
borrows what the agent already received:

```mermaid
flowchart LR
    subgraph laptop["your machine"]
        R["npm run dev · npm run db:*<br/>npm run test:db"] --> W["scripts/with-db.sh"]
        W -- "DATABASE_URL<br/>(in memory only)" --> APP["RPaaS / psql / pg_dump"]
        PF["kubectl port-forward<br/>localhost:15432"]
    end
    subgraph kind["kind cluster"]
        SEC[/"Secret rpaas-db<br/>(written by pgaas-agent)"/]
        PG[("PGaas PostgreSQL<br/>rpaas-dev-host-request-db")]
    end
    W -- "1 · kubectl get secret" --> SEC
    W -- "2 · start or reuse" --> PF
    APP -- "3 · SQL" --> PF --> PG
```

- **Same data as the kind deployment.** Applications and releases you create locally appear in the cluster's
  RPaaS and the other way round. Migrations from local code apply to it too.
- **Nothing to copy.** The password is read from the Secret into the command's environment; it is not printed
  or saved in a file. `db:psql`, `db:backup` and `db:restore` run `psql` and `pg_dump` from the
  `postgres:17-alpine` image, so no local client is needed.
- **The port-forward is cleaned up.** If the script started one, it stops it when the command ends; one that
  was already running on 15432 (PGaas's `make db-port-forward`) is reused and left alone.
- **Tests:** `npm run test:db` runs every test, database tests included, in their own `rpaas_test` schema,
  which is dropped afterwards.
- **No cluster:** `npm run up:postgres`, then `RPAAS_DB=local npm run dev` uses `.env`'s `DATABASE_URL`.

## Before and after

| | 1.6.0: its own Postgres | 1.7.0: PostgreSQL from PGaas |
|---|---|---|
| In RPaaS's namespace | a Postgres StatefulSet, its 1 Gi volume, an init container waiting for it | only a 30 MB agent |
| Password | generated by `make secrets`, in `rpaas-secrets` | generated by PGaas, delivered signed, never in Git or the terminal |
| Local development | a separate Docker Postgres with a fixed dev password | the same database as the cluster |
| Who can see it | anyone with access to the namespace | only RPaaS's own login (others' `CONNECT` is revoked); monitored in PGaas |
| Clean up / reset | delete the Docker volume or the PVC | PGaas → Managed databases → **wipe** or **delete** |
| App code | — | none changed |

## Benefits for RPaaS

- **One database to look after, not two.** No Postgres to run in the namespace or in Docker; PGaas creates,
  monitors and cleans it up.
- **The same database everywhere.** What you test locally is what runs in the cluster.
- **No secrets to handle.** Nobody types or copies the database password; `make pgaas-token` is the only manual
  step, and it does not echo the token.
- **Restarts are safe.** The credentials live in a Secret, and the agent gets the same ones again whenever it
  restarts.
- **Least privilege.** The agent may write only the `rpaas-db` Secret; RPaaS's login can reach only its own
  database.
