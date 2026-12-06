# Deployment

## Container image

The `Dockerfile` builds one image that contains the API and the built web app, served on port 4000. All settings come from [environment variables](../reference/configuration.md), and the image contains no secrets.

```bash
docker build -t rpaas:1.9.0 .
docker compose --profile app up -d --build   # app + Postgres + local ServiceNow → http://localhost:4000
```

Stop `npm run dev` first, because both use port 4000.

| Requirement | Value |
|---|---|
| Port | `4000` |
| Probes | `GET /api/health`. Don't use `/api/health/db` for liveness, or a database outage restarts every pod. |
| User | UID/GID `1000`. `runAsNonRoot` works, and the filesystem can be read-only except `/data`. |
| Storage | Mount a PVC at `/data` with `fsGroup: 1000`. It must be `ReadWriteMany` if more than one replica runs. |
| Secrets | `SESSION_SECRET`, `SN_CLIENT_SECRET` and `SN_WEBHOOK_SECRET`, plus `DATABASE_URL` from `rpaas-db` |
| TLS | Terminate TLS at the Ingress. Over plain HTTP, set `COOKIE_SECURE=false`. |
| Shutdown | `tini` is PID 1, so SIGTERM stops the pod at once. |

## Kubernetes (kind)

`deploy/` runs RPaaS and the local ServiceNow in a kind cluster. The cluster is `learn` by default; set `KIND_CLUSTER` to change it. They go into the namespace `infra-<env>`, shared with PGaas and the other infra apps; `ENV` picks the environment, default `dev` (`make deploy ENV=dev`). The database comes from the PGaas of the same environment. See [Database from PGaas](database-pgaas.md).

**You need:** PGaas running in the cluster, the `pgaas-agent` image (`make agent-image` in the PGaas repo), and `rpaas/dev` listed in PGaas's `registry/databases.json`.

```bash
make pgaas-token     # once: paste the app token from PGaas → Registry → issue token
make deploy          # build → kind load → secrets → apply → wait
make port-forward    # → http://localhost:8101
make status
make undeploy        # RPaaS's own objects only; the shared namespace and the database in PGaas stay
```

| Manifest | Creates |
|---|---|
| `base/` | What runs in every environment, without a namespace ([Kustomize](https://kubectl.docs.kubernetes.io/references/kustomize/), built into `kubectl`) |
| `overlays/<env>/` | `dev`, `qa`, `prod`: the namespace `infra-<env>` (labels `group: infra`, `env: <env>`), the PGaas of that environment for pgaas-agent, and `APP_BASE_URL` for its port-forward (dev 8101, qa 8201, prod 8301). Each overlay's `namespace.yaml` also holds the namespace's shared objects, identical in every repo of the group: the NetworkPolicy `allow-same-environment` (only pods of namespaces with the same `env` label may connect, so dev never reaches qa or prod), a ResourceQuota and container defaults (LimitRange) |
| `base/servicenow-mock.yaml` | The local ServiceNow and its volume |
| `base/app.yaml` | The RPaaS ConfigMap, Service, evidence volume and Deployment |
| `base/pgaas-agent.yaml` | pgaas-agent, with a Role that can write only the `rpaas-db` Secret |

`make secrets` creates `rpaas-secrets` once, with random values, so no keys are in git. RPaaS runs as one replica, because its evidence volume is `ReadWriteOnce`. If the pod doesn't start, `kubectl -n infra-dev logs deploy/rpaas-pgaas-agent` tells you why.

### Moving from the `rpaas` namespace

Up to 1.7.1 RPaaS ran in its own `rpaas` namespace. In `infra-dev` it starts fresh: new keys, an empty database from the PGaas in `infra-dev`, and an empty local ServiceNow. Remove the old one with `kubectl delete namespace rpaas`.

### Upgrading from 1.6.0

From 1.7.0, RPaaS no longer runs its own Postgres. The old one is not removed automatically, and its data is not copied.

1. Back up its data:

   ```bash
   kubectl -n rpaas exec postgres-0 -- pg_dump -U rpaas -d rpaas --clean --if-exists --no-owner > old.sql
   npm run db:restore -- old.sql
   ```

2. Remove the old Postgres:

   ```bash
   kubectl -n rpaas delete statefulset/postgres service/postgres pvc/data-postgres-0
   ```

## Monitoring

The monitoring stack (monitoring-infrastructure, one instance in `infra-dev`) reads `/metrics` on port 4000 in every
environment: the pod template's `prometheus.io/*` annotations opt in, and each namespace's NetworkPolicy
`allow-monitoring` lets only that Prometheus in. The endpoint needs no login and holds counters and timings only:
`http_requests_total` and `http_request_duration_seconds` by method, route pattern and status, plus the Node.js
process metrics (`server/src/metrics.ts`). Logs (stdout) and container CPU/memory are collected without any
setting. In Grafana: dashboard *Kubernetes apps*, app `rpaas`.
