#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
VITE_RIFFLE_READER_ONLY=true bun run build:site
mkdir -p api
bun build apps/api/src/vercel.ts --target=bun --env=disable --outfile=api/server.js
