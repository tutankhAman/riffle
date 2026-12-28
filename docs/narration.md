# On-demand narration

[Discover hook](visuals/streaming/hook.png) · [Highlighted original](visuals/streaming/reading.png) · [Audiobook player](visuals/streaming/book.png)

The speaker above the text toggles automatic narration across cards on this device. Use **Card settings** (•••) for language and playback speed. Language applies to card text and speech. Recall dictation detects the spoken language automatically. Changing speed uses local playback and keeps the same recording. English cards join the opening and hook into one request. Hindi cards use the complete localized passage.

Sarvam uses the book genre to select a consistent narrator for Discover cards, including private imports. The [voice table](../packages/ai/src/speech.ts) sets English and Hindi performances and retains the previous choices for other languages. General and unknown genres and comparison clips retain the original narrator. Deepgram development voices are unchanged.

Changing the speaker creates a new cache key. With generation enabled, the first play generates the new audio within the configured budget. Cache-only installations need matching recordings before the affected cards can play.

The active card waits 300 ms at 65% visibility before requesting English or Hindi speech. Mute stops playback, detaches requests and persists across cards, visits and tabs. A browser that denies autoplay leaves **Listen** available on the same recording. Automatic playback earns no recommendation credit.

Open **Aa → Narrator** and tap a landscape to hear the sample in your reading language. Select a name and confirm with **Use** to save it for all books, including private imports. Back and Escape discard unconfirmed changes. Signed-in readers sync their choice with other reading preferences. Guests keep it on their device. Previewing pauses the book. Press **Listen** to continue. Each narrator has a separate playback time within a passage.

The database migration command installs the pre-recorded demos from `packages/db/src/voice-demos` once per language and speaker. Demo playback reads PostgreSQL and never calls Sarvam. A new narrator can incur generation costs for uncached book passages.

Choose **Listen** at the top of a full book to start with the speech segment containing your place. Open the player for **From beginning**, speed, seek, 15-second skips and a sleep timer. The English original continues through uncited paragraphs. Scrolling away leaves narration running. **Return to narration** brings the current segment back into view. Lock-screen controls depend on the browser’s Media Session support.

Library stores the source block and character offset for reading and listening together. Guest positions persist on this device and account positions sync. The extra playback time within a segment persists locally for guests and lasts for the current sign-in and deletion epoch for accounts. Imported text uses a separate device bookmark scoped to the owner and file. Each opening requires narration consent before the player can send private text for speech.

The card estimates the transition between the two lines using their relative length and the recording duration. The book reader highlights the exact speech segment. A caption follows passages outside the displayed excerpt. There are no inferred word timestamps. Text segmentation preserves dialogue, abbreviations and punctuation without asking a language model to rewrite the book. The first segment of a paragraph targets 140 characters. The hard limit is 450 UTF-16 units. The player requests at most one successor when five seconds of listening remain, adjusted for playback speed.

## Local setup

Use the root launcher with Bun 1.5, Node 22 and Docker. Without configured budgets, `bun run local` allows cached release playback only. Set server credentials only in the ignored root .env. Use `RIFFLE_LOCAL_PORT=4298` if the usual port is occupied.

- For Deepgram, run `bun run local --development-audio` on loopback. Set DEEPGRAM_API_KEY, RIFFLE_DEEPGRAM_ENABLED=true and RIFFLE_DEEPGRAM_CHARACTER_LIMIT to a positive character count or `unlimited`. This policy is independent of Sarvam. Production and CI reject Deepgram.
- For local Sarvam narration, set SARVAM_API_KEY and both RIFFLE_LOCAL_LIMIT_INR and RIFFLE_BULBUL_LIMIT_INR in the ignored root .env. For example, setting both to 100 allows up to ₹100 in total across Bulbul, 105B and Prism, including historical reservations. Each service also respects its own lower limit and enable flags. The direct API requires RIFFLE_AUDIO_MODE=release. Without a shared ceiling, the launcher only enables generation with `--sarvam-audio` (₹45 trial). Keep provider keys out of Vite.
- Local limits use estimated micro-rupees including pricing margins, not provider invoice totals. Keep all three SQLite ledgers in .riffle across restarts. A shared SQLite lock serializes reservations across processes. The shared limit only covers requests through this local installation.
- Run a single API writer with a persistent .riffle directory. Preserve the flux.sqlite and bulbul.sqlite ledgers across restarts. Attempts count even if the connection fails. Sessions share the budget. Multiple hosts need centralized spending controls before deployment.

## Delivery and recovery

The hook checks GET /v1/audio/{idea}/{locale}. A same-origin POST starts streaming after a miss. For book text, POST the English URL with `?part=book` to start at the cited source, or add zero-based block and segment parameters. The server selects approved text and verifies publication, narration and distribution rights. X-Block, X-Segment, X-Next-Block and X-Next-Segment carry the cursor. X-Speech-Text contains the URI-encoded excerpt and X-Speech-Offset its UTF-16 start in the original paragraph. Exclude these headers from logs.

The first listener receives MP3 frames over HTTP. Browsers without MP3 MediaSource support buffer a single segment. A second listener on the same API shares the in-flight result. A canceled player stops immediately. Already submitted speech can finish and enter the cache. Partial responses, invalid frames and withdrawn sources are rejected. Retry a failed recording explicitly after the 60-second reservation expires. No page, chapter or catalog batch runs on startup.

Migration 0006 records asset keys by edition and reserves concurrent misses. Store audio in .riffle/media or, with RIFFLE_CLOUD=enabled, the private R2 bucket under narration. Serve only through the rights-checked API. Keep the database, object store and budget ledgers together for backup and restore. Run `bun run operator withdraw EDITION_ID` again on incomplete deletion. Earlier batch recordings still require an activated manifest. Roll back by disabling generation and redeploying the previous build with the additive index retained.

## Checks

Run `bun run verify` and `bash scripts/test-database.sh`. The historical release rehearsal uses structural MP3 fixtures only. Against an isolated, seeded test database, run `bun run catalog:e2e audio.spec.ts` for the hook and audiobook suites. Keep budgets disabled during ordinary browser tests.

To check real recordings on the local site, use `RIFFLE_TEST_AUDIO=true bun run e2e -c release.config.ts development.spec.ts listen-live.spec.ts --project=phone`. This may consume credits on cache misses. The live checks cover English and Hindi hooks, two adjacent Alice segments and replay. The development run used 417 Deepgram characters. Sarvam used 417 characters for the same material plus 130 for the final inline highlighting check. It reserved ₹1.3128 including the allowance. After a restart with a zero ceiling, both hooks and both book segments played without additional charges in the ledger.

### Local verification record

| Check                              | Result                                                                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Bun workspace verification         | 32 tasks passed, including 153 unit tests. Two large catalog JSON files exceed Biome's normal size limit.      |
| Disposable PostgreSQL 18           | 33 integration tests passed, including competing misses, cache replay, migration and withdrawal.               |
| Chromium desktop and phone layouts | 78 integrated catalog tests and 64 fixture tests passed.                                                       |
| WebKit phone layout                | 12 narration checks passed, including interruption, replay, mute and highlighting.                             |
| Firefox                            | Launch failed before tests ran. The installed Playwright browser could not open its profile.                   |
| Integrated preview                 | Six desktop and phone checks passed against real cached Sarvam recordings and the production-style site build. |

The pstack regression checks first exposed a redundant GET after a streamed POST and acceptance of a truncated response. Both paths are covered by tests. Screenshots show the hook, inline source highlight and fallback caption. Physical devices, distributed budgets and hosted R2 delivery remain outside these local results.
