#!/usr/bin/env bash
# Stream a consistent snapshot into a disposable, network-isolated database.
set -euo pipefail
cd "$(dirname "$0")/.."
POSTGRES_PASSWORD="$(openssl rand -hex 32)"
export POSTGRES_PASSWORD
target=$(docker run --rm --network none -d --tmpfs /var/lib/postgresql -e POSTGRES_PASSWORD postgres:18)
trap 'docker stop "$target" >/dev/null' EXIT
for attempt in {1..60}; do
  if docker exec "$target" pg_isready -U postgres -h 127.0.0.1 >/dev/null; then break; fi
  if [[ "$attempt" == 60 ]]; then exit 1; fi
  sleep 1
done
bash scripts/rehearse.sh exec -T db pg_dump -U postgres -Fc riffle |
  docker exec -i "$target" pg_restore -U postgres --exit-on-error -d postgres
query='SELECT (SELECT count(*) FROM books), (SELECT count(*) FROM ideas), (SELECT count(*) FROM idea_support), (SELECT count(*) FROM source_segments)'
before=$(bash scripts/rehearse.sh exec -T db psql -U postgres -d riffle -Atc "$query")
after=$(docker exec "$target" psql -U postgres -d postgres -Atc "$query")
[[ "$before" == "$after" && "$after" != '0|0|0|0' ]]
printf 'Restored books, ideas, citations and blocks %s\n' "$after"
