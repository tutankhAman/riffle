# Riffle production reader

[Public reader](https://riffle-gamma.vercel.app) · [Vercel project](https://vercel.com/amans-projects-b0488b84/riffle)

Vercel builds the repository root on pushes to main. The build emits Vite assets to apps/web/dist and serves the Bun API through api/server.js. Signed-in users can generate narration, request recall assessment and import documents. Production has no app-level spending ceiling. The public art Worker only serves published keys. A separate authenticated Worker uses the same private R2 bucket for narration and originals. The queue `riffle-production` delivers opaque import IDs to the production callback. PDF imports require consent to send the file to Sarvam Document AI and require reader review before playback.

## Private services

Set SARVAM_API_KEY and GATEWAY_KEY as sensitive Vercel production variables. Wrangler manages the shared GATEWAY_KEY secret on riffle-private. Deploy changes to the private Worker with `bunx wrangler deploy -c deploy/private/wrangler.jsonc`. The canonical URL also appears in the Worker callback. Never expose either secret to Vite. A production database migration must precede API changes. Migration 0008 tracks usage totals, job leases, and pending R2 deletions. Bulbul units are characters requested, Prism units are reported input tokens and Document AI units are pages submitted. Provider billing is authoritative.

Private originals and private recordings use a book-specific R2 prefix. Deleting a book or account queues removal of that prefix. The shelf retries pending cleanup dispatch. Temporary upload parts expire through a delayed queue message after one hour. Check Worker errors and queue retries after a deployment. Submitted material remains subject to the provider’s own retention policy.

## Release an update

Use the pinned Bun and Node 22.13+ from the repository root. Run `bun install --frozen-lockfile`, `bun run check:types` and `bash scripts/build-vercel.sh`. Merge tested changes to main. For manual staging with production settings, link the repository root to the existing riffle project and run `bunx vercel deploy --prod --skip-domain`. Check the staged deployment before using `bunx vercel promote` with its URL.

Vercel Production has the pooled DATABASE_URL, BETTER_AUTH_SECRET and canonical PUBLIC_ORIGIN. Use the canonical host for same-origin writes. To roll back the app, promote a compatible previous deployment from the Vercel dashboard.

## Database

The Singapore Neon project `riffle-production` uses Postgres 18. The root .env targets preview. Never use its defaults for production updates. Initial migrations and catalog publication have already run. For future schema or catalog changes, test on an isolated branch first. Use the production direct connection for both DATABASE_URL and DIRECT_DATABASE_URL in the migration shell and run `bun run db:migrate` and `bun run db:catalog` as needed. Do not seed fixtures. A Vercel rollback does not reverse database changes.

After release, verify Discover on mobile, open a volume, and test account access. Check Vercel transfer and Neon compute and egress regularly. Avoid periodic database polling so Neon can suspend. Cloudflare R2 allowances are account-wide and excess usage can incur charges.

## Publish reader artwork

The Cloudflare Worker in `deploy/media` accepts GET and HEAD for the exact keys in `apps/web/src/feed/art.json`. The bucket stays private. Images are public and cacheable. Never add private documents or recordings to this manifest. Vercel needs no R2 credentials.

Use an authenticated Wrangler session. For a new JPEG cover or WebP illustration, compute its SHA-256 digest and upload the file under its immutable key. For example, with the path to a JPEG in `file`, run

```sh
digest=$(shasum -a 256 "$file" | cut -d' ' -f1)
bunx wrangler@4.177.0 r2 object put "riffle-production-private/art/$digest.jpg" --remote --file "$file" --content-type image/jpeg
```

Use .webp and image/webp for illustrations. Update the manifest for the book, then run

```sh
bunx wrangler@4.177.0 deploy --config deploy/media/wrangler.jsonc
bun scripts/check-art.ts
bun --cwd apps/web run palettes
```

Review the generated colors, then build and deploy the reader. The regular build uses checked-in colors and needs no network access for artwork. The Worker allowlist and frontend manifest must agree, including when rolling back.
