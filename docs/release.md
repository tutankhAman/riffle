# Riffle local acceptance report

[Open the running reader](http://127.0.0.1:4176) · [Phone walkthrough](visuals/release/riffle-phone-demo.webm) · [Setup](../README.md) · [Source and coverage report](catalog.md)

The acceptance target is a single local host. The integrated build serves the prepared catalog, API and accounts on one loopback origin. There is no public deployment. Live Bulbul streaming has a separate [local trial](narration.md). Prism, physical devices and field performance remain unverified. Do not promote this build as a public release.

## Reader evidence

| Requirement | Local evidence                                                                                                                                                                                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1          | [Preference changes](../apps/web/catalog/feed.spec.ts) preserve the visible card and change the next selection.                                                                                                                                     |
| R2          | [Bilingual hook](visuals/narration/phone-hindi.png) with independent listening language. The source is English.                                                                                                                                     |
| R3          | [Allocation samples](ranking.md) cover cold start, broad preferences and depleted pools.                                                                                                                                                            |
| R4          | [First card](visuals/narration/phone-discover.png) shows the hook, art, book and controls.                                                                                                                                                          |
| R5          | [Navigation and retry](../apps/web/catalog/feed.spec.ts) cover 90 unique ideas, cache eviction and browser Back. The offline drag benchmark covers the artwork gesture.                                                                             |
| R6          | [Expansion](../apps/web/catalog/expansion.spec.ts) shows the [prepared answer offline](visuals/reveal/phone-offline.png). Reading credit starts only when the authorized original is visible. Direct source links require a connection.             |
| R7          | [Ranking fixtures](../packages/core/src/ranking.test.ts) cover engagement, decay, unfamiliar books and repeated skips.                                                                                                                              |
| R8          | [Book Mode](visuals/adaptive/desktop-book.png) follows source order, stops at the last chapter and returns to the mixed anchor.                                                                                                                     |
| R9          | [Account journey](../apps/web/catalog/account.spec.ts) verifies reading activity, preferences, saved ideas, two sessions and deletion.                                                                                                              |
| R10         | [Progress checks](../packages/core/src/library.test.ts) count shared source blocks once and ideas independently.                                                                                                                                    |
| R11         | [Reading DNA and history](../apps/web/e2e/library.spec.ts) check the local profile. The integrated account journey verifies activity after signing in from a fresh context.                                                                         |
| R12         | [Narration matrix](narration.md) includes real development playback, replay, cancellation, polling and language independence.                                                                                                                       |
| R13         | [Recall journey](../apps/web/catalog/recall.spec.ts) covers the delay, skip, privacy, partial feedback, self-review, offline recovery and source link. [Prism](recall.md) remains disabled.                                                         |
| R14         | [Cross-engine smoke](../apps/web/catalog/release.spec.ts) and [keyboard and layout tests](../apps/web/e2e/acceptance.spec.ts) complement the [fixture matrix](web-acceptance.md). No physical phone or screen reader was available for this report. |

The archived silent walkthrough uses a synthetic reflection, advances the browser clock for the recall delay and disables audio requests beyond cache checks. It shows genuine self-review with external assessment disabled. The short AI-assisted editions in that recording have since been retired. Attribution, scope and rights are in each catalog manifest. Independent editorial and language certification remain open.

## Local performance

[Raw observations](visuals/release/benchmark.json) from Chromium 161.0.8219.4 on Apple M4, macOS 27.2.1, PostgreSQL 18, 24 editions and 720 ideas. Browser cache disabled, no CPU throttle. The phone column is viewport emulation. Navigation used 9 Mbps down, 1.5 Mbps up and 60 ms added latency. Subsequent interaction used loopback. The benchmark blocks all synthesis requests.

| Measurement                                           | Desktop 1440 × 900 | Phone 390 × 844 |
| ----------------------------------------------------- | -----------------: | --------------: |
| First usable card, five trials, range                 |       993–1,015 ms |    976–1,061 ms |
| Initial feed including simulated network, five trials |           71–79 ms |        75–85 ms |
| Warm continuation handler p95, ten requests           |            21.5 ms |         20.2 ms |
| Warm continuation total p95, ten requests             |            24.2 ms |         23.1 ms |
| Preloaded playback, one trial                         |           141.2 ms |        149.0 ms |
| Offline drag release to painted card                  |            32.3 ms |         33.1 ms |
| Synthetic click to paint p75, 150 advances            |            33.4 ms |         33.4 ms |
| Animation frame interval p95, 300 samples             |            16.7 ms |         16.7 ms |
| Heap after forced collection, before and after        |     4.9 to 5.5 MiB |  4.9 to 5.5 MiB |

Three independent Bun processes with new connection pools on the isolated seeded database took 46.06, 50.17 and 46.21 ms for the first feed handler. Server timing starts inside the handler and excludes response serialization and browser transport. Database pages could already be cached. Hosted cold starts were not measured.

Both sessions showed 151 distinct cards, three mounted slides, no navigation waits, 234 listeners before and after, and zero estimated missed refreshes. Samples reached 16.8 ms, slightly above the nominal 16.67 ms interval. Accept the local 60 Hz result based on no missed refreshes. Refresh at 120 Hz and field INP still require device measurements. The offline drag proves the next card works without waiting for the network. A background GET can check for stored narration after navigation.

## Reproduction and recovery

With the integrated reader running, use `bun run e2e -c release.config.ts release.spec.ts`. Add the account spec only for a disposable synthetic account. Use `RIFFLE_BENCHMARK=true bun run e2e -c release.config.ts performance.spec.ts --project=desktop --project=phone`. Include RIFFLE_TEST_AUDIO=true only after the first English clip is available in authorized development mode. Run `RIFFLE_DEMO=true bun run catalog:e2e demo.spec.ts --project=phone` against the isolated [test database](ranking.md) to record the demo.

The site serves only the marked catalog build and hashed assets. Fixture media, sample APIs, private paths and unlisted files return 404. A restrictive content security policy keeps scripts and connections on origin. Only optional dictation uses the microphone. Auth uses HttpOnly session cookies. No provider key belongs in a Vite variable. Keep the private .riffle directory outside web assets.

Back up the database, .riffle/reader.env, budget ledgers and media together while writes are stopped. Protect the backup as private data. Restore into a separate database first. This drill restored 24 books, 720 ideas, 720 source blocks and two ready audio jobs via pg_dump and pg_restore in the local container. A new database reused the stored audio without another synthesis. Stop the site and worker before switching snapshots. Keep the original volume until restoration is verified. To roll back this launcher, use revision 92f09b2 and its separate web and API commands. This change adds no schema migrations.

Run `bun run local --health` against the running reader database to check job counts and budget ledgers without starting another worker. See [local alerts](operator.md#local-health-and-budget-alerts). Use [operator recovery](operator.md) for failures or withdrawal. Budget ledgers stop new paid requests at the configured caps. No external monitoring or alerts are configured. Before a public rollout, verify on-demand cache access, provider access and budgets, TLS and production cookie routing, backup rotation, distributed limits, cache withdrawal and alerts on the actual infrastructure.
