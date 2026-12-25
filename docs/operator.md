# Local processing

Run from the root with Bun 1.5. Set both database URLs to a local PostgreSQL 18 database. Use the commands in [account setup](account-sync.md), then apply migrations through 0006 with `bun run db:migrate`. Run `bash scripts/test-database.sh` for a separate disposable database and deterministic provider tests. No setup command requires a model key.

## Trust boundary

The operator has publication authority. Process only authorized files locally. This command is unsuitable for public uploads. See [parser limits and sandbox requirements](../packages/ingestion/README.md) and [storage and delivery](../packages/infrastructure/README.md). The temporary parser child has no provider secrets. A child process by itself does not restrict filesystem access.

Local private objects, development clips and the spending ledger reside in the ignored .riffle directory. Protect and back up this directory and the corresponding database together. Use one trusted machine and one persistent ledger for an entire spending authorization. Do not run separate worker installations against the same budget. A signed-in web account grants no operator access.

## Process a book

Use the accompanying small [original story](examples/paper-stars.txt) and [rights file](examples/paper-stars.json) or replace both with authorized content. Supply only the distributable sample for an excerpt. Do not upload the rest of the book. Evidence of rights must be verified by the operator. File metadata is an assertion and the software cannot establish ownership.

```sh
bun run operator upload docs/examples/paper-stars.txt docs/examples/paper-stars.json
bun run operator work
bun run operator status "$SOURCE"
```

Use the returned upload ID for SOURCE. Work handles one available task. For continuous operation run `bun run operator serve` instead. Use status to verify each required task reached ready before continuing. Text, EPUB and digital PDF are supported. Identified scans stop with ocr_required. The Document AI page adapter is fixture-tested and requires a separate authorized OCR broker. The CLI sends no pages to Google.

For an approved live 105B analysis set SARVAM_API_KEY and RIFFLE_105B_LIMIT_INR in the private server environment. A zero ceiling disables requests. See [budget accounting](catalog.md). Analyze one selected source block at a time. The CLI numbers blocks from one. Each command schedules at most one proposal. Only the selected block leaves the worker.

```sh
bun run operator analyze "$SOURCE" 1
bun run operator work
bun run operator status "$PROPOSAL"
bun run operator review "$SOURCE" .riffle/review.json "$PROPOSAL"
```

Use the returned analysis ID for PROPOSAL. Additional proposal IDs from the same source can follow it in reading order. Review the proposed edition locally. Verify rights, story, attribution, translations, hook payoff, recall answer, quote and topic. Correct the copy under edition.ideas. Preserve the trace, IDs, source and block references. If a proposal cannot be verified, omit it by preparing a fresh review file. No publication occurs at this stage.

```sh
bun run operator approve .riffle/review.json "Reviewer name"
bun run operator export "$REVIEW_HASH" .riffle/edition.json
bun run operator publish "$REVIEW_HASH"
```

Approval returns REVIEW_HASH. The exported document matches the [prepared catalog](catalog.md) schema. Publishing a matching version again adds zero records. Changed text needs a new version. The command refuses to overwrite an existing review, export or download path.

## Narration and recovery

The reader uses [on-demand streaming](narration.md) directly. These operator commands are for separate development jobs.

Use DEEPGRAM_API_KEY and RIFFLE_DEEPGRAM_ENABLED=true for explicit development requests. Production and CI reject development synthesis. Each clip command returns a deterministic job ID. Use the appropriate ID in place of CLIP. The downloaded file contains synthetic speech. Protect downloads independently from object storage.

```sh
bun run operator clip paper-stars-v1-1 en
bun run operator clip paper-stars-v1-1 hi
bun run operator work
bun run operator work
bun run operator download "$CLIP" .riffle/sample.mp3
```

A transaction records each task and outbox entry. The worker claims a three-minute lease. Transient failures retry after ten and twenty seconds. A third failure dead-letters the job. Invalid proposals and exhausted credits stop immediately. Correct the problem before `bun run operator resume "$JOB"`. A new prompt version creates a new analysis task. A voice change does not reparse or reanalyze. Unknown billing outcomes retain the maximum reservation.

Use `bun run operator withdraw paper-stars-v1` to halt publication and remove managed clips. Repeat on storage failure. The command cannot revoke independently copied downloads. Roll back processing by stopping workers and retaining jobs for recovery. Never serve the private bucket. Local operation uses neither a public CDN nor external queues. A remote deployment needs isolated credentials, a restricted parser, durable budget storage, an authenticated delivery gate, cache purge verification and separate authorization.

## Local trial

The story's input was parsed once. Two invalid analysis attempts stayed unpublished. Prompt revision riffle-ideas-v3 returned a verified supporting quote using 260 input and 176 output tokens. Review corrected the Hindi name to रीना and shortened both questions. The publication digest was 638fb400b979b549aab8e4281c588ceadf4ab501e1f305bcfa39b73ee29d3363. Card paper-stars-v1-1 references block paper-stars-v1-s1. Its analysis job was fde459fbd3c31081b912510de6d80f921d97be34f47e81942c2b41151d25c1e2.

First publication inserted one edition and replay inserted zero. Two requests per language created one job each. The worker recorded 42 English and 44 Hindi characters, and an empty third poll. Both clips decoded fully and were checked by listening. The combined 105B ledger across experiments and this trial recorded 107,328 micro-rupees including the tax allowance. This is a local estimate. No Bulbul, OCR or hosting charges were authorized.

## Local health and budget alerts

Run `bun run local --health` with the reader database running. This reads the local launcher's configuration, which disables paid Sarvam calls. To inspect separate operator caps, set DATABASE_URL to the intended loopback database and run `bun run operator health` from the same project root as the operator. Neither command sends a provider request. The report contains aggregate counts and ledger totals only.

Exit code 0 means no alerts, 2 means inspect the JSON alerts, and 1 means the check failed. A running worker checks approximately once a minute between jobs and logs alert codes on changes and recovery. A stopped or stalled worker cannot report its own failure. Run the command independently when checking a backlog.

- Investigate dead jobs, expired leases, queued retries and queued work more than five minutes past due. Counts can overlap. Check the worker before resuming a job.
- A finite cap warns at 80% and reports exhaustion at 100%. These are local reservations including uncertain outcomes. A large request may be refused before the cap. Check provider receipts before changing any limit.
- Sarvam amounts use millionths of a rupee. Deepgram uses characters, with null for an unlimited character cap. Zero means disabled by budget. Provider enable flags, credentials and service availability are separate checks.
- Missing ledgers count as unused on first run. Restore all ledgers before resuming a recovered installation. An unreadable ledger or malformed limit raises an alert.
