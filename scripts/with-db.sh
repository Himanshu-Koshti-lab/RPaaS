#!/usr/bin/env bash
# Runs a command with DATABASE_URL set to RPaaS's PGaas database (see scripts/pgaas-db.sh), and stops the
# port-forward afterwards if it started one.  RPAAS_DB=local: the DATABASE_URL in .env instead.
#
#   scripts/with-db.sh <command> [args...]
#   scripts/with-db.sh --psql [psql args...]     psql from the postgres:17-alpine image (no local client needed)
#   scripts/with-db.sh --pg-dump [args...]       pg_dump, the same way
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

source scripts/pgaas-db.sh
trap '[ -z "${PGAAS_STARTED_PORT_FORWARD:-}" ] || pgaas_db_stop' EXIT
trap 'exit 130' INT TERM   # run the EXIT trap on Ctrl+C or kill too

case "${1:-}" in
  --psql | --pg-dump)
    tool=$([ "$1" = --psql ] && echo psql || echo pg_dump); shift
    # The URL goes in as an environment variable, not an argument, so it does not show in `ps`.
    tty=$([ -t 0 ] && [ -t 1 ] && echo -t || true)
    docker run --rm -i $tty --network host -e DATABASE_URL postgres:17-alpine \
      sh -c "exec $tool \"\$DATABASE_URL\" \"\$@\"" "$tool" "$@"
    ;;
  *)
    "$@"
    ;;
esac
