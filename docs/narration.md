# Narration and recall checks

The reader plays the approved question in English or Hindi. The original story and source are English text. Audio has no verified word timings, so playback adds no source coverage. Only the active card checks the cache. An explicit Listen action can request development synthesis on loopback. Changing the card or narration language cancels pending playback.

## Local playback

Run the API and worker from the repository root with the same local database and private .riffle directory. Set RIFFLE_AUDIO_MODE=development, RIFFLE_DEEPGRAM_ENABLED=true and an authorized RIFFLE_DEEPGRAM_CHARACTER_LIMIT. Provide DEEPGRAM_API_KEY privately. Keep the worker running with `bun run operator serve`. Run `RIFFLE_TEST_AUDIO=true bun run catalog:e2e development.spec.ts --workers=1` only on a seeded local test database when development synthesis is authorized. CI, remote origins and production processes cannot use this playback mode.

GET /v1/audio/{idea}/{locale} resolves current permissions and returns approved bytes with private, no-store caching. A cache miss returns 404. A same-origin POST for a development clip returns 202 when queued and 200 when ready. It accepts no custom narration text. A failed job needs operator inspection and an explicit resume. A missing ready object needs restoration from backup. See [operator recovery](operator.md) and [typed recall](recall.md).

## Release preparation

Run this zero-synthesis command first. The output path is optional and must be new.

```sh
bun run operator release preview .riffle/preview.json
```

The local 24-book preview found 1,440 missing variants, 29,299 English characters and 27,971 Hindi characters. With a [base rate](https://docs.sarvam.ai/api/getting-started/pricing) of ₹2 per 1,000 characters, the estimate was ₹114.54. The ledger would reserve ₹137.448 with a 20% allowance. This is an estimate, not a provider invoice. Verify pricing and get separate spending authorization before enabling RIFFLE_BULBUL_LIMIT_INR. The default is zero. The local ledger retains reservations on unknown outcomes and retries count against the same ceiling.

For an authorized batch use the preview hash as HASH and set the maximum number of new clips as COUNT. Omitting COUNT requests at most one missing clip. Keep one writer on a single host with durable storage. Run preview again after interruption, check remaining spend, then resume with the same hash if the catalog is unchanged.

```sh
bun run operator release generate "$HASH" "$COUNT"
bun run operator release preview
```

Run a fresh preview once generation finishes. Check that `missing` is zero and retain the resulting `hash` and `reviewHash` as `HASH` and `REVIEW_HASH`. An incomplete preview returns a null `reviewHash`. The catalog hash identifies the expected variants. The review hash binds each variant to its exact recording bytes. Inspect the language, voice and audible playback of those recordings before activating them.

```sh
bun run operator release activate "$HASH" "$REVIEW_HASH"
```

Activation rechecks the catalog, MP3 structure, bilingual coverage and reviewed digests before atomically replacing the local manifest. If any recording changes, inspect the change and repeat the preview and review. The previous pointer stays in place on failure. Version 1 manifests require a new preview, review and activation before the version 2 reader will serve them. Keep a backup of the last verified store for recovery. Release delivery requires manifest membership, an exact audio digest and current rights. Withdrawing the edition removes both languages. Leave RIFFLE_AUDIO_MODE=release in production. No production request can start a synthesis job.

## Verification matrix

| Scenario                                                             | Evidence                                                                                                                                                                              |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| English text with English or Hindi narration                         | Two actual Deepgram jobs, one attempt per language on desktop. Phone playback and replay used zero new jobs.                                                                          |
| Hindi text with English or Hindi narration                           | Browser tests switch text independently with local audio fixtures.                                                                                                                    |
| Cache misses, partial batches, duplicate requests, credit exhaustion | Worker and release tests simulate interruptions, repeated runs, overlapping requests, damaged objects, insufficient budget and withdrawal.                                            |
| Network failure or stale card                                        | Browser tests retry after 503, poll a queued variant, cancel delayed playback and retain readable text.                                                                               |
| Delayed typed recall                                                 | Chromium submits a synthetic answer with no microphone, shows the reference and reopens the cited paragraph. Skip sends no request. Offline and uncertain outcomes remain unassessed. |
| Release services                                                     | Bulbul and Prism live use remains disabled. Mocked contract tests cannot verify provider acceptance, voice quality or scoring accuracy. No release manifest has been activated.       |

## Full catalog rehearsal

Run `bash scripts/test-database.sh` with Docker available. The [release rehearsal](../apps/api/catalog/release.test.ts) uses the seeded PostgreSQL catalog and a temporary media directory. Each structural MP3 fixture carries its own idea and language marker. No speech provider is called.

The first batch stores 37 variants. Reopening the store generates the remaining 1,403. A complete preview and activation enable delivery, and a repeat batch generates zero. The test checks bytes, media type and cache policy at all 1,440 release URLs. It also checks that an unactivated recording stays inaccessible, a production POST cannot start synthesis and a removed file stops playing. This verifies delivery and recovery. Real recordings still need listening checks before activation.
