#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
(
  cd apps/web
  VITE_RIFFLE_CATALOG=true VITE_RIFFLE_LIVE=true VITE_RIFFLE_READER_ONLY=true bun run build
  test -s dist/index.html
  test "$(cat dist/catalog-build)" = v1
)
mkdir -p api
bun build apps/api/src/vercel.ts --target=bun --env=disable --outfile=api/server.js
