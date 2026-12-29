#!/usr/bin/env bash
set -euo pipefail

bun scripts/catalog-sync.ts
export POSTGRES_PASSWORD
POSTGRES_PASSWORD="$(openssl rand -hex 32)"
if [[ "${GITHUB_ACTIONS:-}" == true ]]; then
  echo "::add-mask::$POSTGRES_PASSWORD"
fi
container="$(docker run --rm -d --tmpfs /var/lib/postgresql -e POSTGRES_PASSWORD \
  -e POSTGRES_DB=riffle_test -p 127.0.0.1::5432 postgres:18)"
trap 'docker stop "$container" >/dev/null' EXIT
address="$(docker port "$container" 5432/tcp)"
export DATABASE_URL="postgres://postgres:${POSTGRES_PASSWORD}@${address}/riffle_test"
export DIRECT_DATABASE_URL="$DATABASE_URL"
for attempt in {1..60}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d riffle_test >/dev/null; then
    break
  fi
  if [[ "$attempt" == 60 ]]; then
    echo "PostgreSQL did not become ready" >&2
    exit 1
  fi
  sleep 1
done
bash scripts/test-upgrades.sh "$container"
bun run db:migrate
bun run db:seed
bun test apps/api/integration --timeout=45000
bun test packages/db/integration --timeout=45000
bun test apps/api/catalog --timeout=45000
bun test apps/worker/integration --timeout=45000
