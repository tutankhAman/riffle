#!/usr/bin/env bash
# Start the integrated site without inheriting any hosted database configuration.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
bun scripts/catalog-sync.ts
name=riffle-reader
if [[ "${1:-}" == "--health" ]]; then
  [[ -f .riffle/reader.env && "$(docker inspect -f '{{.State.Running}}' "$name")" == true ]] || {
    echo "Start the local reader database before checking health." >&2
    exit 1
  }
fi
mkdir -p .riffle
credentials=.riffle/reader.env
if [[ ! -f "$credentials" ]]; then
  if docker container inspect "$name" >/dev/null 2>&1 || docker volume inspect "$name" >/dev/null 2>&1; then
    echo "Restore .riffle/reader.env for the existing reader database." >&2
    exit 1
  fi
  db_password=$(openssl rand -hex 32)
  auth_secret=$(openssl rand -hex 32)
  [[ "$db_password" =~ ^[0-9a-f]{64}$ && "$auth_secret" =~ ^[0-9a-f]{64}$ ]] || exit 1
  (set -C; printf 'POSTGRES_PASSWORD=%s\nBETTER_AUTH_SECRET=%s\n' "$db_password" "$auth_secret" > "$credentials")
fi
while IFS='=' read -r key value; do
  if [[ "$key" =~ ^(POSTGRES_PASSWORD|BETTER_AUTH_SECRET)$ && "$value" =~ ^[0-9a-f]{64}$ ]]; then
    export "$key=$value"
  else
    echo "Invalid local database credentials file." >&2
    exit 1
  fi
done < "$credentials"
: "${POSTGRES_PASSWORD:?Missing local database password}" "${BETTER_AUTH_SECRET:?Missing local auth secret}"
if docker container inspect "$name" >/dev/null 2>&1; then
  [[ "$(docker inspect -f '{{index .Config.Labels "riffle.local"}}' "$name")" == reader ]]
  if [[ "${1:-}" != "--health" ]]; then docker start "$name" >/dev/null; fi
else
  docker run -d --name "$name" --label riffle.local=reader \
    --mount "type=volume,src=$name,dst=/var/lib/postgresql" \
    -e POSTGRES_PASSWORD -e POSTGRES_DB=riffle -p 127.0.0.1::5432 postgres:18 >/dev/null
fi
address=$(docker port "$name" 5432/tcp)
[[ "$address" =~ ^127\.0\.0\.1:[0-9]+$ ]] || exit 1
export DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@$address/riffle"
unset POSTGRES_PASSWORD
export DIRECT_DATABASE_URL="$DATABASE_URL" PUBLIC_ORIGIN=http://127.0.0.1:4176 PORT=4176 HOST=127.0.0.1
export RIFFLE_SERVE_SITE=true RIFFLE_CLOUD=disabled RIFFLE_PRISM_ENABLED=false
# The reader can use the existing local 105B budget only for enabled imports.
if [[ " $* " != *" --imports "* ]]; then
  export RIFFLE_105B_LIMIT_INR=0
fi
# Bun loads .env inside the API process, not in this shell. Resolve just
# the numeric speech policy here so a shell default cannot mask that value.
RIFFLE_BULBUL_LIMIT_INR="$(bun -e '
  const env = process.env;
  console.log(env.RIFFLE_LOCAL_LIMIT_INR !== undefined
    ? env.RIFFLE_BULBUL_LIMIT_INR ?? "0"
    : process.argv[1] === "--sarvam-audio" ? "45" : "0")
' -- "${1:-default}")"
export RIFFLE_BULBUL_LIMIT_INR
for attempt in {1..60}; do
  if docker exec "$name" pg_isready -h 127.0.0.1 -U postgres -d riffle >/dev/null; then break; fi
  if [[ "$attempt" == 60 ]]; then echo "Local database unavailable" >&2; exit 1; fi
  sleep 1
done
if [[ "${1:-}" == "--health" ]]; then
  exec bun apps/worker/src/cli.ts health
fi
if [[ " $* " == *" --imports "* ]]; then
  docker build --target parser -t riffle:parser .
  export RIFFLE_IMPORTS=docker
fi
bun run db:migrate
bun run db:catalog
bun run build:site
export RIFFLE_AUDIO_MODE=release
if [[ "${1:-}" == "--development-audio" ]]; then
  export RIFFLE_AUDIO_MODE=development
fi
if [[ -n "${RIFFLE_LOCAL_PORT:-}" ]]; then
  [[ "$RIFFLE_LOCAL_PORT" =~ ^[0-9]{4,5}$ ]] || exit 1
  export PORT="$RIFFLE_LOCAL_PORT" PUBLIC_ORIGIN="http://127.0.0.1:$RIFFLE_LOCAL_PORT"
fi
echo "Opening Riffle at $PUBLIC_ORIGIN"
bun apps/api/src/index.ts
