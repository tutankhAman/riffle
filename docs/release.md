# Riffle local acceptance report

[Open the running reader](http://127.0.0.1:4176) · [Phone walkthrough](visuals/release/riffle-phone-demo.webm) · [Setup](../README.md) · [Source and coverage report](catalog.md)

The acceptance target is a single local host. The integrated build serves the prepared catalog, API and accounts on one loopback origin. There is no public deployment. Live Bulbul streaming has a separate [local trial](narration.md). Physical devices and field performance remain unverified. Do not promote this build as a public release.

## Reader evidence

| Requirement | Local evidence                                                                                                                                                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1          | [Preference changes](../apps/web/catalog/feed.spec.ts) preserve the visible card and change the next selection.                                                                                                                                              |
| R2          | [Bilingual hook](visuals/narration/phone-hindi.png) with independent listening language. The source is English.                                                                                                                                              |
| R3          | [Allocation samples](ranking.md) cover cold start, broad preferences and depleted pools.                                                                                                                                                                     |
| R4          | [First card](visuals/narration/phone-discover.png) shows the hook, art, book and controls.                                                                                                                                                                   |
| R5          | [Navigation and retry](../apps/web/catalog/feed.spec.ts) cover 90 unique ideas, cache eviction and browser Back. The offline drag benchmark covers the artwork gesture.                                                                                      |
| R6          | [Expansion](../apps/web/catalog/expansion.spec.ts) shows the [prepared answer offline](visuals/reveal/phone-offline.png). Reading credit starts only when the authorized original is visible. Direct source links require a connection.                      |
| R7          | [Ranking fixtures](../packages/core/src/ranking.test.ts) cover engagement, decay, unfamiliar books and repeated skips.                                                                                                                                       |
| R8          | [Book Mode](visuals/adaptive/desktop-book.png) follows source order, stops at the last chapter and returns to the mixed anchor.                                                                                                                              |
| R9          | [Account journey](../apps/web/catalog/account.spec.ts) verifies reading activity, preferences, saved ideas, two sessions and deletion.                                                                                                                       |
| R10         | [Progress checks](../packages/core/src/library.test.ts) count shared source blocks once and ideas independently.                                                                                                                                             |
| R11         | [Reading DNA and history](../apps/web/e2e/library.spec.ts) check the local profile. The integrated account journey verifies activity after signing in from a fresh context.                                                                                  |
| R12         | [Narration matrix](narration.md) includes real development playback, replay, cancellation, polling and language independence.                                                                                                                                |
| R13         | [Recall journey](../apps/web/catalog/recall.spec.ts) covers the delay, skip, privacy, partial feedback, self-review, offline recovery and source link. [Prism](recall.md) accepted two synthetic answers in an isolated live check. It stays off by default. |
| R14         | [Cross-engine smoke](../apps/web/catalog/release.spec.ts) and [keyboard and layout tests](../apps/web/e2e/acceptance.spec.ts) complement the [fixture matrix](web-acceptance.md). No physical phone or screen reader was available for this report.          |

The silent walkthrough uses a synthetic reflection, advances the browser clock for the recall delay and disables audio requests beyond cache checks. It shows genuine self-review with external assessment disabled. Attribution, scope and rights are in each catalog manifest. Independent editorial and language certification remain open.

## Local performance

[Raw observations](visuals/release/benchmark.json) from Chromium 161.0.8219.4 on Apple M4, macOS 27.2.1, PostgreSQL 18, 24 editions and 720 ideas. Browser cache disabled, no CPU throttle. The phone column is viewport emulation. Navigation used 9 Mbps down, 1.5 Mbps up and 60 ms added latency. Subsequent interaction used loopback. The benchmark blocks all synthesis requests.

| Measurement                                           | Desktop 1440 × 900 | Phone 390 × 844 |
| ----------------------------------------------------- | -----------------: | --------------: |
| First usable card, five trials, range                 |       1011–1131 ms |     978–1047 ms |
| Initial feed including simulated network, five trials |           72–80 ms |        74–82 ms |
| Warm continuation handler p95, ten requests           |            30.6 ms |         94.1 ms |
| Warm continuation total p95, ten requests             |            32.7 ms |        111.4 ms |
| Preloaded playback, one trial                         |            15.7 ms |         12.2 ms |
| Offline drag release to painted card                  |            32.1 ms |         32.6 ms |
| Synthetic click to paint p75, 150 advances            |            33.4 ms |         33.5 ms |
| Animation frame interval p95, 300 samples             |            16.7 ms |         16.8 ms |
| Heap after forced collection, before and after        |       5 to 5.9 MiB |    5 to 5.9 MiB |

Before restricting the directory join, ten starts took 2.05–2.17 seconds. These integrated Bun trials used a seeded test database and already cached audio. The following cold handler measurements are historical.

Three independent Bun processes with new connection pools on the isolated seeded database took 46.06, 50.17 and 46.21 ms for the first feed handler. Server timing starts inside the handler and excludes response serialization and browser transport. Database pages could already be cached. Hosted cold starts were not measured.

Both sessions showed 151 distinct cards, three mounted slides and no navigation waits. Listeners rose from 225 to 261. Estimated missed refreshes were zero on desktop and two in phone emulation. Accept for local testing with those exceptions. Sustained 60 Hz, memory stability across hours, 120 Hz and field INP remain unverified.

## Container rehearsal

Run `bash scripts/rehearse.sh` with current Docker Compose and BuildKit. Open [the rehearsal](http://127.0.0.1:4280). The worker and API share the database network namespace. Only the HTTP port is published to loopback. The initializer migrates and publishes the catalog without fixtures. Paid providers are disabled. Credentials live in .riffle/rehearsal.env. Use `bash scripts/rehearse.sh ps` to inspect health and `bash scripts/rehearse.sh down` to stop while retaining state. Preserve both volumes and the credentials when backing up. For rollback stop the stack, check out the previous compatible revision and rebuild against a restored copy if the schema changed. Never attach the rehearsal to production data.

The rehearsal passed the guest and two-session account journeys in Chromium at desktop and phone widths, WebKit at phone width and containerized Firefox (Playwright 1.60). The account test sends the browser’s current UTC offset in minutes using the JavaScript getTimezoneOffset convention so the API can match the reader’s local day. The fixture suite passed 64 cases, the prepared suite 78 and database integration 33.

## Reproduction and recovery

With the integrated reader running, use `bun run e2e -c release.config.ts release.spec.ts`. Add the account spec only for a disposable synthetic account. Use `RIFFLE_BENCHMARK=true bun run e2e -c release.config.ts performance.spec.ts --project=desktop --project=phone`. Include RIFFLE_TEST_AUDIO=true only after the first English clip is available in authorized development mode. Run `RIFFLE_DEMO=true bun run catalog:e2e demo.spec.ts --project=phone` against the isolated [test database](ranking.md) to record the demo.

The site serves only the marked catalog build and hashed assets. Fixture media, sample APIs, private paths and unlisted files return 404. A restrictive content security policy keeps scripts and connections on origin. Only optional dictation uses the microphone. Auth uses HttpOnly session cookies. No provider key belongs in a Vite variable. Keep the private .riffle directory outside web assets.

Back up the database, .riffle/reader.env, budget ledgers and media together while writes are stopped. Protect the backup as private data. Restore into a separate database first. Run `bash scripts/restore-drill.sh` to stream a database snapshot into a temporary offline PostgreSQL container. The rehearsal restored 24 books, 720 ideas, 720 citations and 22,028 source blocks. The drill compares row counts and does not copy media or secrets. Stop the site and worker before switching snapshots. Keep the original volume until restoration is verified. This change adds no schema migrations.

Run `bun run local --health` against the running reader database to check job counts and budget ledgers without starting another worker. See [local alerts](operator.md#local-health-and-budget-alerts). Use [operator recovery](operator.md) for failures or withdrawal. Budget ledgers stop new paid requests at the configured caps. No external monitoring or alerts are configured. Before a public rollout, verify on-demand cache access, provider access and budgets, TLS and production cookie routing, backup rotation, distributed limits, cache withdrawal and alerts on the actual infrastructure.
