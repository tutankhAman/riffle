# Prepared editions

Use `bun run catalog:report` to verify checksums and inspect edition depth, paragraph counts, idea counts and English and Hindi hook lengths. The report runs without credentials. It counts Unicode code points, including spaces and punctuation. It does not request audio.

## Reading rights

The 48 classics use the public-domain transcriptions identified in their edition files and [reading guides](classics.md). The Riffle attribution identifies this project. The editorial pass is AI-assisted, with no claim of independent human certification. No licensed third-party pages, scraped books, provider recordings or private imports belong in this catalog. Each edition identifies the allowed uses of its included material. The English source is authoritative. Hook translations are available in Hindi. An empty Hindi passage array means no translation is available.

The original Riffle microbooks are retired. Their IDs remain in `.catalog-cache/retired.json` so a catalog refresh preserves reader history while excluding those editions from discovery. Each of the eight genres has six books. The 961 ideas are distributed by editorial selection, with no fixed count per book. Each idea has its own English setup, reveal, source span and recall question. Each published source supports quotation, translation, narration and distribution in its specified scope. Separate authorization is necessary to run a paid model. Development audio is excluded from release assets.

For a new edition, keep the title, author, primary genre and work ID stable. Increase the version and give new cards edition-specific IDs. Never edit a published version in place. Store the file at `.catalog-cache/<primary-genre>/<book-id>/edition.json`. The manifest fields and arrays share a file to prevent partial reads.

- Blocks are ordered, with a stable ID, chapter, optional page reference and normalized source text.
- A card points to a zero-based block index. The quote must occur exactly once in that block. Stored offsets are zero-based UTF-16 indices with an exclusive end.
- Check the hook in both languages, the answer to its promise, recall prompt, attribution, and quoted source before accepting. A digest pins the exact review payload. It does not authenticate the reviewer. Restrict publication access to trusted operators.
- The source hash covers the block array. The review hash covers the entire edition except the review object. Both are SHA-256 over UTF-8 JSON with sorted object keys and original array order.

## Revising the writing

The signed-off source, quotations and initial card wording live in each edition. Keep these files immutable. Store a new English setup in `apps/api/src/openings/classics.json` in source order. Store revised hook pairs, reveals and recall corrections in `.catalog-cache/editorial.json` under the full idea ID. A different edition has different IDs. A source change still requires a new edition.

The feed and reading view apply the same edits to published cards. Narration uses the current hook in each language, so any change to the spoken text produces a new audio key. Regenerate the release preview before approving any batch. Recall assessment uses the current prompt and answer with the original passage. Reader progress and saved IDs stay in place.

## Local verification

Use the isolated PostgreSQL setup in [account sync](account-sync.md). Set both database URLs to the local test database. Run from the workspace root.

```sh
bun run db:migrate
bun run db:seed
bun test apps/api/integration --timeout=45000
bun run db:catalog
bun run db:catalog
bun test packages/db/integration --timeout=45000
bun run catalog:report
```

The fixture seed is independent. It creates the five sample books required by the existing interface. The prepared seed validates all files before the transaction. It inserts new editions in batches and skips identical versions, preserving reader activity and publication flags. Neither seed imports a model client. The integration test also attempts to publish a different book with duplicate idea IDs and checks that no book record survives. Use a disposable database as the tests create sample accounts.

Apply migrations 0002 and 0003 after the account migrations. They add manifests, source segments and supporting ranges and allow untranslated passages. For rollback, disable discovery for the affected edition by setting its published flag to false. Keep the source and reader history intact. Restore from a separate backup if reversing the schema. Reverting the paragraph constraint while untranslated books are present would fail.

## Provider checks

A local 105B trial with a new two-sentence passage produced a suggestion asking why Rina folded exactly one hundred stars. The source did not explain the number. The corrected question asks what she hid in each star. This distinction is why exact quote verification alone cannot approve a card. In development, Deepgram Flux rendered that corrected question in English and Hindi. Both MP3 files decoded completely and the spoken questions matched. These local samples are excluded from the repository.

The 105B ledger uses one persistent SQLite database per local budget. It reserves the full context at the uncached rate and the requested output limit before sending a request. It releases unused funds only after a valid token receipt. Failed requests with unknown usage retain their reservation. The estimate includes a 20% allowance. Verify [current provider rates](https://docs.sarvam.ai/api/getting-started/pricing) before enabling a run. Do not duplicate or delete the ledger to retry a blocked job.

Speech assets include provider, model, locale, voice, text, idea, scope and encoding version in their keys. Development requests opt out of training. A complete MPEG frame sequence is required before storage. The Bulbul adapter has been exercised with fixtures only. Live Bulbul requires a separate cost preview and authorization.

Flux also requires RIFFLE_DEEPGRAM_CHARACTER_LIMIT. The default is zero. An authorized local operator can set a cumulative character cap or explicitly choose unlimited. Each attempt reserves its characters in the same local speech ledger before dispatch. HTTP partial responses, broken frames and truncated files with declared Xing or Info lengths are rejected. For raw streams without any declared length, a clean cut exactly between frames can still be indistinguishable from a complete stream. Keep playback verification in the release gate.

Migrations here target the small prototype database. Migration 0002 validates the replacement check under a table lock. For a large production table, stage constraint validation separately across committed transactions before rollout.

## Catalog files

Run `bun run catalog:sync` to restore the public R2 release pinned in [catalog.lock.json](../catalog.lock.json). The first download requires internet access. Bun install, local startup, CI and the production build also restore it. If you install with scripts disabled, run sync before invoking individual tests. The verified archive in `.riffle/` supports offline restores. Read guides and editions under `.catalog-cache/<genre>/<book-id>/`. Paths in the classics guide are relative to this directory's root, `.catalog-cache/`.

Treat the cache as disposable. Sync replaces local edits. Work on a separate copy for publishing.

1. Run `cp -R .catalog-cache .riffle/draft` with a fresh draft path. Edit the draft, keeping all editions, guides and indexes together. Review the complete diff. The archive is public.
2. Run `digest=$(bun scripts/pack-catalog.ts .riffle/draft)`. Upload with `bunx wrangler r2 object put "riffle-production-private/catalog/$digest.json.gz" --remote --file ".riffle/releases/$digest.json.gz" --content-type application/gzip`.
3. Add the digest to the allowlist in `deploy/catalog/index.js`, retaining prior releases. Deploy with `bunx wrangler deploy -c deploy/catalog/wrangler.jsonc`. Update the SHA-256 pin, sync, compare the restored tree with the draft, then run `bun run catalog:report`, `bun run verify` and `bash scripts/test-database.sh`.
4. Publish to an isolated database before following [production deployment](../deploy/README.md). The app bundles the indexes at build time. Coordinate the app deployment with database publication. A full refresh can withdraw missing books.

Roll back a build by reverting the pin and rebuilding. Database changes require separate reconciliation. The initial storage migration changes no production rows.
