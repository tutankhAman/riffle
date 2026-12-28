# Private books

Open [Private books](http://127.0.0.1:4280/imports) from Library after starting `bash scripts/rehearse.sh`. Sign in or create an account. Confirm that you can import the book. Select a UTF-8 TXT, digital PDF, scanned PDF or EPUB up to 16 MiB. Locked files and malformed input may fail. Choose **Read with Riffle** to save the book to Library and start card creation after extraction, or **Just read** to save it without cards. OCR finishes automatically. You can leave the page once the book appears in Library. There is no book-count limit.

[Phone shelf](visuals/imports/private-shelf.png) · [Desktop](visuals/imports/desktop.png) · [Reader](visuals/imports/private-reader.png) · [Highlight during playback](visuals/imports/playing.png)

## Covers and cards

You can edit the title, author, genre and language later in Library. Riffle checks for EPUB artwork or the first PDF page in the browser. **Find on Open Library** looks up the ISBN when available, then the title and author. Only this button contacts Open Library and its image hosts. Check the edition before continuing. Uploading an image or using the cloth cover also works offline from Open Library. In Discover, private books use the selected cover across the full card. Classics keep their [original illustrations](classics.md#artwork-for-the-first-seven-books) and show the book cover as a thumbnail.

**Just read** opens the reader without card generation. **Read with Riffle** sends selected passages, title, genre and earlier hooks to Sarvam 105B. For hosted imports the browser extracts PDF text, and the private library stores the original PDF for figures. Riffle automatically sends pages with a large image and no readable body text to Sarvam OCR. The original pages stay available if the OCR budget runs out. Cards use the available text and skip image placeholders. Local parsing uses Docker. Narration requires separate consent for Bulbul.

Each 1,500 characters counts as about one page. The initial targets are 5 cards under 50 pages, 10 through 100, 15 through 200, 25 through 400, 35 through 600 and 45 beyond that. Each batch adds up to five verified quotes and bilingual hooks. A completed batch stays available if a later one fails. Library shows progress, approximate cost from returned usage and a retry option. After reading, **Edit details & cards** can request two additional batches from the portion reached.

Discover and book narration each have their own language preference. English, Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil and Telugu are supported. English and Hindi card openings are prepared in advance. Other card translations are requested when the card becomes active. The private card audio button sends its opening to Sarvam on demand.

**Listen in** selects the output language. When it differs from the source, Sarvam 105B translates requested segments before Bulbul v4 Flash narrates them. The reader marks the original segment during playback. This uses both the translation and speech budgets. Migration 0010 caches translations by source, language and book. Deleting a private book removes its cached translations and recordings. A translation failure leaves the source available.

Migration 0009 stores the cover, metadata and cards on the private book. Discover mixes private cards into **For you** on the device. Choose **My books** or **Classics** to separate them. Bookmarks, likes, saved card numbers, review and completion state for imports stay on this device under the account ID. Deleting an import clears its local state on this device. The book and its cards never enter the public catalog.

## Import budgets

Production OCR has one ₹50 allowance across all users, starting when this counter is deployed. It never resets automatically. Each submitted page reserves ₹1.20, including a margin, so at most 41 pages can be processed. The counter tracks reservations and can differ from the provider invoice. Card generation is separate. When the allowance runs out, fully scanned books remain readable as images without generated cards.

Local, preview and test imports share a separate ₹10 allowance per database for OCR and card generation. Card batches reserve up to ₹1.73 and release unused funds on a confirmed receipt. Timeouts keep their reservation. Both counters persist across retries, restarts and account deletion. Production uses the server’s VERCEL_ENV, falling back to NODE_ENV outside Vercel. CI and RIFFLE_TEST_IMPORTS=true force test mode.

## Processing and privacy

- The trusted API checks the session and origin. Migration 0007 stores source bytes, a digest, processing state, extracted blocks and cached recordings in private PostgreSQL tables. Only the owner can request a document. A foreign key removes recordings on book deletion and books on account deletion. Clearing public history leaves private books intact. Database administrators and backups can access this data. Use encrypted, access-controlled storage and a defined backup expiry before public hosting.
- The parser runs unprivileged with no network, no secrets, a read-only root, a 64 MiB temporary filesystem, 768 MiB RAM, one CPU and 64 processes. Compose uses a dedicated Unix socket. The local CLI uses disposable Docker containers. Both use the existing ingestion package and perform OCR locally with Poppler and Tesseract in English and Hindi. The reader displays embedded illustrations above the extracted text. Select a figure or **View original page** to inspect the PDF with its original layout and zoom in.
- One extraction runs at a time per local API. An overlapping job can fail and be retried. Work interrupted for 90 seconds becomes retryable on refresh. Retry uses the retained file. Delete a corrupt file to replace it. A versioned update prevents a late result from restoring deleted data. Files, transcripts and titles stay out of public indexes, recommendations and application logs.
- Audio requires separate consent. The player uses the existing speech segmentation, streaming and one-chunk lookahead. It sends only requested segments to Sarvam. The cache key includes the private book ID. The budget ledger stores opaque identifiers, counts and charges. Deleting a book cannot retract a segment already sent to the provider or remove past billing records.

## Local verification

For local cards, set `SARVAM_API_KEY` and a positive `RIFFLE_105B_LIMIT_INR` in the server environment, then run `bun run local --imports`. The shared local spending limit also applies when configured. The container rehearsal disables provider calls. To try live audio locally, set SARVAM_API_KEY and use `bun run local --sarvam-audio --imports` with Docker running. This uses the [cumulative trial ledger](narration.md). Use `bun run local --imports` for local parsing without new audio charges.

Run `RIFFLE_LOCAL_PORT=4280 RIFFLE_TEST_IMPORTS=true bun run e2e -c release.config.ts imports.spec.ts --project=phone`. The [examples](../apps/web/catalog/examples) contain original test prose written for this repository and may be used for testing. The two PDFs present the same sentence as text and a rasterized scan. The [browser test](../apps/web/catalog/imports.spec.ts) uses a disposable account and exercises duplicate and corrupt uploads, retry, OCR correction and deletion. The [integration tests](../apps/api/integration/api.test.ts) cover cross-account denial, delayed processing, cached replay and cascading deletion.

A separate live trial read The Quiet Garden twice. Two Bulbul requests reserved ₹0.2328 in total. Replay made no new paid requests. Deleting the synthetic account left zero private editions and recordings in its test database.

To roll back, stop uploads, allow jobs to settle, back up the database and deploy the previous build. Retain the additive tables so user books survive rollback. The previous build cannot read them.

For the simulated card test, start a separate local API on a disposable development database with `SARVAM_API_KEY=test-only`, `RIFFLE_105B_LIMIT_INR=10`, Docker imports and a loopback public origin. Use `bun --preload ./apps/api/integration/card-fixture.mjs apps/api/src/index.ts` in that test workspace. Run `RIFFLE_TEST_CARD_FIXTURE=true RIFFLE_LOCAL_PORT=4176 bun run e2e -c release.config.ts private-cards.spec.ts` against the integrated site on that port. The preload intercepts the Sarvam call and Playwright supplies the cover search responses.
