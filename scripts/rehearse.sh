#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
mkdir -p .riffle
secrets=.riffle/rehearsal.env
unset POSTGRES_PASSWORD BETTER_AUTH_SECRET
if [[ ! -f "$secrets" ]]; then
  if docker volume inspect riffle-rehearsal_database >/dev/null 2>&1; then
    echo "Restore $secrets before reopening this database." >&2
    exit 1
  fi
  db_password=$(openssl rand -hex 32)
  auth_secret=$(openssl rand -hex 32)
  [[ "$db_password" =~ ^[0-9a-f]{64}$ && "$auth_secret" =~ ^[0-9a-f]{64}$ ]] || exit 1
  (set -C; printf 'POSTGRES_PASSWORD=%s\nBETTER_AUTH_SECRET=%s\n' "$db_password" "$auth_secret" > "$secrets")
fi
compose() { docker compose -f compose.yaml --env-file "$secrets" "$@"; }
if [[ $# -eq 0 ]]; then
  compose build init parser
  compose up -d --wait --wait-timeout 120
  echo "Open http://127.0.0.1:4280"
else
  compose "$@"
fi
