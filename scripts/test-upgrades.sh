#!/usr/bin/env bash
# Called only inside test-database.sh's disposable PostgreSQL cluster.
set -euo pipefail
container=${1:?missing test container}
database=${DATABASE_URL:?}
[[ "$database" == postgres://postgres:*@127.0.0.1:*/riffle_test ]]
for history in fresh production friends catalog; do
  name="upgrade_${history}_test"
  docker exec "$container" createdb -U postgres "$name"
  export DATABASE_URL="${database%/*}/$name"
  export DIRECT_DATABASE_URL="$DATABASE_URL"
  bun packages/db/checkUpgrade.ts "$history" prepare
  if [[ "$history" == production ]]; then
    docker exec "$container" pg_dump -U postgres -Fc -f /tmp/pre-upgrade.dump "$name"
  fi
  bun packages/db/checkUpgrade.ts "$history" upgrade
  if [[ "$history" == production ]]; then
    docker exec "$container" createdb -U postgres recovery_test
    docker exec "$container" pg_restore --exit-on-error -U postgres -d recovery_test /tmp/pre-upgrade.dump
    restored=$(docker exec "$container" psql -U postgres -d recovery_test -Atc "
      SELECT stage, auto_cards, blocks->0->>'text', to_regclass('public.catalog_revision') IS NULL
      FROM private_books JOIN users ON users.id = private_books.user_id WHERE private_books.id='draft'")
    [[ "$restored" == "review|t|Keep me|t" ]]
    echo "Verified pre-upgrade recovery"
  fi
done
