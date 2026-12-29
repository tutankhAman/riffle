FROM oven/bun:1.5.0 AS runtime
FROM node:26.15.1-bookworm-slim AS deps
COPY --from=runtime /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
COPY --parents apps/api/package.json apps/worker/package.json apps/web/package.json packages/*/package.json ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --ignore-scripts --network-concurrency 16
RUN install -d -m 700 -o node /ipc

FROM deps AS parser
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr-eng tesseract-ocr-hin tesseract-ocr && rm -rf /var/lib/apt/lists/*
COPY --parents packages/ingestion/src ./
USER node
CMD ["bun","--no-install","packages/ingestion/src/service.ts"]

FROM deps AS site
COPY --parents tsconfig.json apps/api/src apps/worker/src apps/web/src apps/web/*.ts apps/web/*.html apps/web/tsconfig.json ./
COPY --parents packages/*/src packages/db/migrations scripts catalog.lock.json ./
RUN bun run build:site && chown -R node:node /app/.catalog-cache && install -d -m 700 -o node /app/.riffle
USER node
ENV NODE_ENV=production RIFFLE_SERVE_SITE=true RIFFLE_AUDIO_MODE=release
CMD ["bun","apps/api/src/index.ts"]
