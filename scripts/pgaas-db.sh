# Use RPaaS's PGaas database (rpaas-dev-host-request-db) from your machine.
#
#   source scripts/pgaas-db.sh     (scripts/with-db.sh, used by `npm run dev` and `npm run db:*`, does this)
#
# Reads the Secret "rpaas-db" that pgaas-agent wrote in the kind cluster, makes sure PGaas's PostgreSQL is
# reachable on localhost:$PGAAS_LOCAL_PORT (a kubectl port-forward, started if needed), and exports
# DATABASE_URL. The password is never printed or written to a file.
#
# Needs: kubectl pointing at the kind cluster, with RPaaS deployed there once (`make deploy`).
# RPAAS_DB=local uses DATABASE_URL from .env instead (the Docker Postgres from `npm run up`).

PGAAS_LOCAL_PORT="${PGAAS_LOCAL_PORT:-15432}"
# RPaaS and PGaas share one namespace per environment (infra-dev, ...).
RPAAS_NS="${RPAAS_NS:-infra-dev}"
PGAAS_PF_PID_FILE="${PGAAS_PF_PID_FILE:-$(pwd)/.pgaas-port-forward.pid}"

_pgaas_fail() { echo "pgaas-db: $*" >&2; return 1; }

_pgaas_port_open() { (exec 3<>"/dev/tcp/127.0.0.1/$PGAAS_LOCAL_PORT") 2>/dev/null; }

_pgaas_get() { kubectl -n "$RPAAS_NS" get secret rpaas-db -o jsonpath="{.data.$1}" | base64 -d; }

pgaas_db_env() {
  command -v kubectl >/dev/null || { _pgaas_fail "kubectl not found (or set RPAAS_DB=local)"; return 1; }
  if [ -z "$(kubectl -n "$RPAAS_NS" get secret rpaas-db -o jsonpath='{.data.PGDATABASE}' 2>/dev/null)" ]; then
    _pgaas_fail "no Secret rpaas-db in the cluster yet. Run 'make deploy' once (it gets the database from PGaas),
           or check: kubectl -n $RPAAS_NS logs deploy/rpaas -c pgaas-agent.  Docker Postgres instead: RPAAS_DB=local"
    return 1
  fi

  # Reuse a port-forward that is already there (PGaas's `make db-port-forward` uses the same port), else start one.
  if ! _pgaas_port_open; then
    kubectl -n "$RPAAS_NS" port-forward svc/postgres "$PGAAS_LOCAL_PORT:5432" >/dev/null 2>&1 &
    echo $! > "$PGAAS_PF_PID_FILE"
    for _ in $(seq 1 30); do _pgaas_port_open && break; sleep 0.3; done
    _pgaas_port_open || { _pgaas_fail "could not reach PGaas PostgreSQL on localhost:$PGAAS_LOCAL_PORT"; return 1; }
    PGAAS_STARTED_PORT_FORWARD=1
  fi

  # The Secret's DATABASE_URL points at the cluster address; the same login, through the port-forward.
  local url; url=$(_pgaas_get DATABASE_URL)
  export DATABASE_URL="${url/@$(_pgaas_get PGHOST):$(_pgaas_get PGPORT)\//@localhost:$PGAAS_LOCAL_PORT/}"
  echo "🐘 Database: $(_pgaas_get PGDATABASE) from PGaas (localhost:$PGAAS_LOCAL_PORT)" >&2
}

# Stops the port-forward, but only if this script started it.
pgaas_db_stop() {
  # Already gone is fine: Ctrl+C reaches the whole process group, port-forward included.
  if [ -f "$PGAAS_PF_PID_FILE" ]; then kill "$(cat "$PGAAS_PF_PID_FILE")" 2>/dev/null || true; fi
  rm -f "$PGAAS_PF_PID_FILE"
}

if [ "${RPAAS_DB:-pgaas}" = "local" ]; then
  # .env's DATABASE_URL (the app reads .env itself; the db:* commands need it exported).
  [ -z "$DATABASE_URL" ] && [ -f .env ] && export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | cut -d= -f2-)"
  echo "💾 Database: from .env (RPAAS_DB=local)" >&2
else
  pgaas_db_env || return 1 2>/dev/null || exit 1
fi
