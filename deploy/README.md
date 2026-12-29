# Riffle production reader

[Public reader](https://riffle.aamn.dev)

Vercel builds the repository root on pushes to main. The build emits Vite assets to apps/web/dist and serves the Bun API through api/server.js. Signed-in users can generate narration, request recall assessment and import documents. Production has no app-level spending ceiling. The public art Worker only serves published keys. A separate authenticated Worker uses the same private R2 bucket for narration and originals. The queue `riffle-production` delivers opaque import IDs to the production callback. PDF imports require consent to send the file to Sarvam Document AI. Recognized text becomes available automatically.

## Private services

Set SARVAM_API_KEY and GATEWAY_KEY as sensitive Vercel production variables. Wrangler manages the shared GATEWAY_KEY secret on riffle-private. Deploy changes to the private Worker with `bunx wrangler deploy -c deploy/private/wrangler.jsonc`. The canonical URL also appears in the Worker callback. Never expose either secret to Vite. A production database migration must precede API changes. Migration 0008 tracks usage totals, job leases, and pending R2 deletions. Bulbul units are characters requested, Prism units are reported input tokens and Document AI units are pages submitted. Provider billing is authoritative.

Private originals and private recordings use a book-specific R2 prefix. Deleting a book or account queues removal of that prefix. The shelf retries pending cleanup dispatch. Temporary upload parts expire through a delayed queue message after one hour. Check Worker errors and queue retries after a deployment. Submitted material remains subject to the provider’s own retention policy.

## Reader upgrade checks

1. Run `bash scripts/test-database.sh`. It tests four schema histories twice and restores a pre-upgrade backup on disposable Postgres. Before promotion, repeat on a private Neon branch created from the current production database and retain a recovery point.
2. Apply migrations through 0020. Migration 0020 adds the voice_demos table. The migration command installs the 66 prerecorded samples. Migration 0019 repairs older installations that skipped the auto_cards or nullable next_at changes. Keep the existing journal entries and timestamps intact. Verify OCR drafts, weekly opt-outs and existing Friends before releasing. Leave the published catalog intact during this schema update.
3. Deploy the private Worker first. Check a controlled queued import reaches the canonical callback directly, retries pending work and completes once. Promote the reader redirect only after this passes. Verify a legacy browser link retains its path and query. API and authentication paths must bypass the redirect.
4. Run `cd apps/web && bun run e2e -c published.config.ts` for a read-only check of the live directory, search and Book Mode boundaries. Check the reported totals against the intended catalog release.

## Release an update

Use the pinned Bun and Node 22.13+ from the repository root. Run `bun install --frozen-lockfile`, `bun run check:types` and `bash scripts/build-vercel.sh`. Merge tested changes to main. For manual staging with production settings, link the repository root to the existing riffle project and run `bunx vercel deploy --prod --skip-domain`. Check the staged deployment before using `bunx vercel promote` with its URL.

Vercel Production has the pooled DATABASE_URL, BETTER_AUTH_SECRET and canonical PUBLIC_ORIGIN. Use the canonical host for same-origin writes. To roll back the app, promote a compatible previous deployment from the Vercel dashboard.

## Database

The Singapore Neon project `riffle-production` uses Postgres 18. The root .env targets preview. Never use its defaults for production updates. Initial migrations and catalog publication have already run. For future schema or catalog changes, test on an isolated branch first. Use the production direct connection for both DATABASE_URL and DIRECT_DATABASE_URL in the migration shell and run `bun run db:migrate` and `bun run db:catalog` as needed. Do not seed fixtures. A Vercel rollback does not reverse database changes.

After release, verify Discover on mobile, open a volume, and test account access. Check Vercel transfer and Neon compute and egress regularly. Avoid periodic database polling so Neon can suspend. Cloudflare R2 allowances are account-wide and excess usage can incur charges.

## Publish reader media

The private R2 bucket holds the originals. The riffle-art Worker serves the README banner and keys in `apps/web/src/feed/art.json` and `apps/web/src/speech.json` over GET and HEAD. Use only approved public material. Keep reader uploads, private recordings and credentials out of both manifests.

Use the Bun version in `.bun-version` and authenticate Wrangler on the publishing machine. For token-based publishing set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` there. The website build needs neither secret.

1. Run `bun run media:art --publish book-id cover.jpg illustration.webp` from the repository root for each new book. For speech, use the relevant [publisher](#publish-speech) with `--publish`. Run publishers sequentially. Each uploads missing objects, reads them back, checks SHA-256 and updates its manifest. Art publishing also creates the 400 px WebP used on the first card.
2. Review the manifest changes. Run `bun run media:deploy` to publish the Worker allowlist, then `bun run media:verify` to check all public URLs, hashes and audio ranges. When replacing an existing key, preserve access for older clients during rollout by keeping the prior key in the Worker allowlist until the previous release is retired.
3. After art changes run `bun --cwd apps/web run palettes` and review colors. Use `bun run media:art --restore-thumbs` to rebuild missing thumbnails from live originals. Rebuild the [web previews](#web-previews) before releasing the reader. Include manifests, thumbnails and palettes with the reader release. Keep originals outside Git.
4. Run `bun run build:site` and serve the integrated build on an isolated test database. From apps/web run `RIFFLE_VERIFY_MEDIA=true RIFFLE_LOCAL_PORT=4176 bunx playwright test -c release.config.ts media.spec.ts --project=phone --project=desktop` with the actual port. Verify the reader before removing working copies. Release the website separately.

For rollback restore the matching reader and Worker manifests together. Keep previous R2 objects available.

## Publish speech

Select the appropriate script under [publish](../apps/worker/src/publish/) for [previews](../apps/worker/src/publish/preview.ts), [questions](../apps/worker/src/publish/questions.ts) or [comparisons](../apps/worker/src/publish/comparisons.ts). Generate and review material before publishing. These jobs can use paid provider credits.

## Publish a catalog release

Treat the cache as disposable. Sync replaces local edits. Work on a separate copy for publishing.

1. Run `cp -R .catalog-cache .riffle/draft` with a fresh draft path. Edit the draft, keeping all editions, guides and indexes together. Review the complete diff. The archive is public.
2. Run `digest=$(bun scripts/pack-catalog.ts .riffle/draft)`. Upload with `bunx wrangler r2 object put "riffle-production-private/catalog/$digest.json.gz" --remote --file ".riffle/releases/$digest.json.gz" --content-type application/gzip`.
3. Add the digest to the allowlist in `deploy/catalog/index.js`, retaining prior releases. Deploy with `bunx wrangler deploy -c deploy/catalog/wrangler.jsonc`. Update the SHA-256 pin, sync, compare the restored tree with the draft, then run `bun run catalog:report`, `bun run verify` and `bash scripts/test-database.sh`.
4. Publish to an isolated database before following [database deployment](#database). The app bundles the indexes at build time. Coordinate the app deployment with database publication. A full refresh can withdraw missing books.

Roll back a build by reverting the pin and rebuilding. Database changes require separate reconciliation.

## Web previews

The integrated build downloads a verified preview pack once and emits individual files under `/assets/`. The app serves small WebP covers, 400 px AVIF or WebP card previews and full R2 illustrations for high-density screens. Existing previews keep working if the full-size artwork host is unavailable.

When publishing new art, run these commands from the repository root after restoring the 400 px thumbnails. Supply the 48 original JPEG covers and 48 WebP illustrations from the art manifest in `.riffle/originals/`, named by their SHA-256 hashes with extensions. The generator verifies the originals and only selects an AVIF if it saves at least 3% and matches or exceeds the existing preview’s luminance similarity to the resized source.

```sh
bun apps/web/optimize-art.ts .riffle/originals
digest=$(bun -p 'require("./apps/web/src/feed/variants.json").sha256')
bunx wrangler r2 object put "riffle-production-private/catalog/$digest.json.gz" --remote --file ".riffle/$digest.json.gz" --content-type application/gzip
```

Add the digest to the release allowlist in `deploy/catalog/index.js`, retain earlier digests and deploy the catalog Worker. Commit `apps/web/src/feed/variants.json` with the art manifest. Verify a fresh integrated build and run the genre test in `apps/web/catalog/media.spec.ts` with the release configuration.
