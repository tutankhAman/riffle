# Private books

Open [Private books](http://127.0.0.1:4280/#/imports) from Library after starting `bash scripts/rehearse.sh`. Sign in or create an account. Confirm that you can import the book. Select a UTF-8 TXT, digital PDF, scanned PDF or EPUB up to 16 MiB. Locked files and malformed input may fail. The shelf holds up to 20 documents per account. Review and correct recognized pages against the original copy before reading or listening.

[Phone shelf](visuals/imports/private-shelf.png) · [Desktop](visuals/imports/desktop.png) · [OCR review](visuals/imports/review.png) · [Reader](visuals/imports/private-reader.png) · [Highlight during playback](visuals/imports/playing.png)

## Processing and privacy

- The trusted API checks the session and origin. Migration 0007 stores source bytes, a digest, processing state, reviewed blocks and cached recordings in private PostgreSQL tables. Only the owner can request a document. A foreign key removes recordings on book deletion and books on account deletion. Clearing public history leaves private books intact. Database administrators and backups can access this data. Use encrypted, access-controlled storage and a defined backup expiry before public hosting.
- The parser runs unprivileged with no network, no secrets, a read-only root, a 64 MiB temporary filesystem, 768 MiB RAM, one CPU and 64 processes. Compose uses a dedicated Unix socket. The local CLI uses disposable Docker containers. Both use the existing ingestion package and perform OCR locally with Poppler and Tesseract in English and Hindi. Check page order and mixed text and image pages manually. Only detected scans enter review.
- One extraction runs at a time per local API. An overlapping job can fail and be retried. Work interrupted for 90 seconds becomes retryable on refresh. Retry uses the retained file. Delete a corrupt file to replace it. A versioned update prevents a late result from restoring deleted data. Files, transcripts and titles stay out of public indexes, recommendations and application logs.
- Audio requires separate consent. The English player uses the existing speech segmentation, streaming and one-chunk lookahead. It sends only requested segments to Sarvam. The cache key includes the private book ID. The budget ledger stores opaque identifiers, counts and charges. Deleting a book cannot retract a segment already sent to the provider or remove past billing records.

## Local verification

The container rehearsal disables provider calls. To try live audio locally, set SARVAM_API_KEY and use `bun run local --sarvam-audio --imports` with Docker running. This uses the [cumulative trial ledger](narration.md). Use `bun run local --imports` for local parsing without new audio charges.

Run `RIFFLE_LOCAL_PORT=4280 RIFFLE_TEST_IMPORTS=true bun run e2e -c release.config.ts imports.spec.ts --project=phone`. The [examples](../apps/web/catalog/examples) contain original test prose written for this repository and may be used for testing. The two PDFs present the same sentence as text and a rasterized scan. The [browser test](../apps/web/catalog/imports.spec.ts) uses a disposable account and exercises duplicate and corrupt uploads, retry, OCR correction and deletion. The [integration tests](../apps/api/integration/api.test.ts) cover cross-account denial, delayed processing, cached replay and cascading deletion.

A separate live trial read The Quiet Garden twice. Two Bulbul requests reserved ₹0.2328 in total. Replay made no new paid requests. Deleting the synthetic account left zero private editions and recordings in its test database.

To roll back, stop uploads, allow jobs to settle, back up the database and deploy the previous build. Retain the additive tables so user books survive rollback. The previous build cannot read them.
