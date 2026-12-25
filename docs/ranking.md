# Discovery ranking

Run `bun test packages/core/src/ranking.test.ts` for deterministic allocation checks. Run `bun test apps/api/catalog/feed.test.ts` against a migrated, catalog-seeded database whose name ends in `_test` for API checks. The latter temporarily withdraws a card and creates a disposable account.

## Measured allocations

Each row counts distinct ideas selected in pages of 15. The two synthetic fixtures keep every target pool supplied. The remaining rows use the prepared 24-book catalog ordered by edition ID and source position, with no previous history or recall attempts.

| Reader                                            | Cards | Active | Preferred | Related | Unfamiliar | Recall |
| ------------------------------------------------- | ----: | -----: | --------: | ------: | ---------: | -----: |
| New, synthetic topic match                        |   150 |      0 |       120 |      15 |         15 |      0 |
| Established, synthetic                            |   300 |    150 |        75 |      30 |         30 |     15 |
| No preferences                                    |   150 |      0 |         0 |       0 |        150 |      0 |
| Science selected, first page                      |    15 |      0 |        13 |       0 |          2 |      0 |
| Science selected, ten pages                       |   150 |      0 |        90 |       0 |         60 |      0 |
| Fiction selected, The Rain Yard liked, first page |    15 |      8 |         4 |       2 |          1 |      0 |
| Fiction selected, The Rain Yard liked, ten pages  |   150 |     30 |        67 |      27 |         26 |      0 |

With no preferences, discovery rotated through 15 books on page one and all 24 by page ten. Science contained 90 eligible ideas. Without a related topic or active author, its 80 and 10 preferred and unfamiliar weights were divided by 90 until the 90 science ideas ran out. The remaining slots went to unfamiliar books. With one favorite, all 30 of its ideas appeared once. Other books in its genre qualified as related. The catalog-wide byline Riffle gives no evidence of author affinity.

At each slot, divide available weights by their sum and add those fractions to the session balances. Select the pool with the highest balance after adjacency penalties and subtract one from that balance. Carry fractions into the next page. An empty pool releases its share. If every eligible pool has zero target weight, divide slots evenly. Recently delivered titles incur a rotation penalty, while exact idea IDs stay excluded across languages for the session. Unread ideas and due recall precede rereads. Book Mode bypasses scoring and follows source block, quote offset and idea order.

## Evidence and limits

Signed-in pages read committed preferences on each new selection. A book like adds 10 until removed. Saves add 7 to matching topics and give the saved idea extra priority. A sample preference raises topic affinity without creating a book like. A finished passage adds 7, a return day 8, a skip subtracts 3, and evidence of opened context adds 5. Implicit interest halves every 14 days. Passage completion uses its own timestamp. The reader projection records skips and active days as book-level aggregates, so those signals decay from the book's last activity. Topic suppression uses the last recorded idea as a proxy for skipped topics. A topic carrying at least two skips of negative weight waits until fresh alternatives run out, unless the reader has explicitly liked that book. A completed preview adds 2. The browser estimates completion when at least 90% of an active heading stays visible with focus for 50 milliseconds per character, with a 2.5 second minimum. Changing text or losing focus resets the timer. A deliberate foreground listen through the end adds 3. Each contributes once per idea across languages, with independent decay from the first qualifying event. Neither contributes source coverage, reading time or recall eligibility. A completed recall adds 10 to its idea. Unattempted explored ideas become due after the same 30-second demonstration interval as the reader.

Guest requests carry at most eight genre labels and 64 IDs per preference list. The service stores temporary selections and allocation balances. It never records selections as visits. A guest's detailed activity and recall schedule stay on the device.

## Session behavior

The first request ID identifies a selection. PostgreSQL serializes appends with a row lock. Continuations require the correct authenticated owner or guest cookie, mode and edition, and an opaque cursor issued by that session. Locale and preference changes affect future selection without invalidating replay. Each delivery checks current publication and distribution rights, so a replay can shrink after withdrawal. It never fills a withdrawn slot with a different card.

A session expires after 30 minutes, holds at most 64 pages and considers at most 960 compact candidate records per selection. This covers the current 720-card catalog. A larger collection needs indexed pool sampling beyond that window. New sessions reclaim up to 32 expired rows per request. Expired sessions are inaccessible even before reclamation. A stale cursor returns HTTP 409. The client starts a fresh selection with a new request ID and preserves its reading anchor locally.

## Local browser verification

Use an isolated PostgreSQL database whose name ends in `_test`. With both database URLs set to it, run `bun run db:migrate`, `bun run db:seed`, `bun run db:catalog`, then `bun run catalog:e2e`. This starts the API on loopback port 3000 and a built preview on 4175. The preview sets both `VITE_RIFFLE_LIVE=true` and `VITE_RIFFLE_CATALOG=true`. These settings require the catalog and same-origin API proxy.

Chromium recorded this sequence on a 390 × 844 viewport and a 1440 × 900 viewport. The trace covers data requests under /v1, excluding static files and session checks.

| Action                              | Requests                                     |
| ----------------------------------- | -------------------------------------------- |
| Start                               | GET /v1/directory, POST /v1/feed             |
| Swipe to the second card            | None                                         |
| Save, like, change text to Hindi    | None                                         |
| Open the context, then go back      | GET /v1/editions/a-mile-of-ink-v1/text       |
| Open the book, then enter Book Mode | Two GETs to the same edition, one per screen |
| Return to discovery                 | None                                         |
| Reload                              | GET /v1/directory, POST /v1/feed             |

The browser retains a sliding selection of 75 cards and a directory of all published ideas. It fetches original paragraphs by edition. Guests send positive sample genres and compact book preferences. They can use the recall link even when their next mixed page has no due cards.
