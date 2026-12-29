#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bun scripts/catalog-sync.ts
(
  cd apps/web
  VITE_RIFFLE_CATALOG=true VITE_RIFFLE_LIVE=true VITE_RIFFLE_CLOUD=true bun run build
  test -s dist/index.html
  test "$(cat dist/catalog-build)" = v1
)
bun build apps/api/src/vercel.ts --target=bun --env=disable --outfile=apps/api/dist/reader.js
